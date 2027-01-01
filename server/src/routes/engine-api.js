// Dashboard API for the media engine. Mounted under /api/engine, admins only.
import { Router } from 'express';
import { pool, tx } from '../db.js';
import { HttpError } from '../auth.js';
import { assertPublicUrl } from '../url-guard.js';
import { UUID_RE } from '../jobs/service.js';
import { workerStatus } from '../status.js';
import { addSong, REUSE_DAYS } from '../engine/tasks.js';
import { addTask, approveRun, createRun, ensureShows, remakeRun, retryRun, skipRun } from '../engine/runs.js';
import { adapterOf, connector, draftsOnly, getChannels, PLATFORMS, repost } from '../engine/posting.js';
import * as youtube from '../engine/youtube.js';
import { NAMES } from '../engine/posts.js';
import { startConnect } from './oauth.js';

/** Styles of edit, in the order they are offered. Made in maker/src/formats; `phonk` is the original edit. */
const FORMATS = ['misclick', 'opening', 'trick', 'puzzle', 'anime', 'soldier', 'review', 'kingwalk', 'hungry', 'arcade', 'phonk'];
const THEMES = ['uranium', 'ultraviolet', 'magma', 'ice', 'rose', 'toxicgold'];
const router = Router();
router.use((req, _res, next) => next(req.isAdmin ? undefined : new HttpError(404, 'not_found', 'Not found')));

const h = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    next(err);
  }
};
const bad = (m) => new HttpError(400, 'bad_request', m);
const id = (req) => {
  if (!UUID_RE.test(req.params.id)) throw new HttpError(404, 'not_found', 'Not found');
  return req.params.id;
};

const RUN_SQL = `
  SELECT r.*, to_char(r.local_date, 'YYYY-MM-DD') AS day, s.type, s.name AS show_name, s.timezone,
         j.status AS job_status, j.progress AS job_progress, j.output_url, j.video,
         coalesce((SELECT jsonb_agg(jsonb_build_object('platform', p.platform, 'state', p.state, 'url', p.url, 'publishAt', p.publish_at,
                    'publishedAt', p.published_at, 'blocked', p.blocked, 'error', p.error) ORDER BY p.platform DESC)
                   FROM posts p WHERE p.run_id = r.id AND p.take = r.take), '[]') AS posts
    FROM runs r JOIN shows s ON s.id = r.show_id LEFT JOIN jobs j ON j.id = r.job_id`;

const runPublic = (r) => ({
  id: r.id, show: { id: r.show_id, type: r.type, name: r.show_name }, timezone: r.timezone, kind: r.kind, day: r.day, state: r.state, take: r.take,
  steps: r.steps, content: r.content, postAt: r.post_at, holdReason: r.hold_reason, error: r.error, posterUrl: (r.video?.width > r.video?.height ? null : r.content.coverUrl) || r.poster_url, createdAt: r.created_at,
  videoUrl: r.job_status === 'done' ? r.output_url : null, video: r.video,
  render: r.job_status ? { status: r.job_status, progress: r.job_status === 'done' ? 1 : Number(r.job_progress) || 0 } : null,
  posts: r.posts,
});
const showPublic = (s) => ({
  id: s.id, type: s.type, name: s.name, enabled: s.enabled, rehearsal: s.rehearsal, approval: s.approval, timezone: s.timezone,
  startTime: s.start_time, postTime: s.post_time, days: s.days, settings: s.settings, themes: s.type === 'chess' ? THEMES : [], formats: s.type === 'chess' ? FORMATS : [],
});
const channelPublic = (c) => (c ? { title: c.title, status: c.status, error: c.error, connectedAt: c.connected_at, drafts: draftsOnly(c.platform, c) } : null);
const channelsPublic = async () => {
  const have = await getChannels();
  return Object.fromEntries(PLATFORMS.map((p) => [p, channelPublic(have[p])]));
};

async function getRun(runId) {
  const { rows } = await pool.query(`${RUN_SQL} WHERE r.id = $1`, [runId]);
  if (!rows[0]) throw new HttpError(404, 'not_found', 'Video not found');
  return rows[0];
}
async function getShow(showId) {
  const show = (await ensureShows()).find((s) => s.id === showId);
  if (!show) throw new HttpError(404, 'not_found', 'Show not found');
  return show;
}

/** The next seven days of one show: which have a slot, when, and the run that fills it. */
async function week(show) {
  const { rows } = await pool.query(
    `SELECT to_char(d, 'YYYY-MM-DD') AS day, extract(dow FROM d)::int = ANY($2) AS on,
            ((d::date + CASE WHEN $4::time < $3::time THEN 1 ELSE 0 END) + $4::time) AT TIME ZONE $1 AS post_at, r.id, r.state, r.content->>'title' AS title
       FROM generate_series((now() AT TIME ZONE $1)::date::timestamp, ((now() AT TIME ZONE $1)::date + 6)::timestamp, interval '1 day') d
       LEFT JOIN runs r ON r.show_id = $5 AND r.kind = 'daily' AND r.local_date = d::date ORDER BY d`,
    [show.timezone, show.days, show.start_time, show.post_time, show.id],
  );
  return rows.map((r) => ({
    day: r.day, show: show.name, timezone: show.timezone, slot: show.enabled && r.on, postAt: r.post_at, run: r.id ? { id: r.id, state: r.state, title: r.title } : null,
  }));
}

router.get('/', h(async (req, res) => {
  const tz = String(req.query.tz || '');
  const shows = await ensureShows(validZone(tz) ? tz : 'UTC');
  // In front: whatever is waiting or being worked on, then today's videos, then the latest.
  const front = await pool.query(
    `${RUN_SQL} ORDER BY r.state = 'held' DESC, r.state IN ('making', 'rendering', 'checking', 'ready', 'posting') DESC,
       (r.local_date = (now() AT TIME ZONE s.timezone)::date AND r.state <> 'skipped') DESC, r.created_at DESC LIMIT 4`,
  );
  const busy = (r) => ['held', 'making', 'rendering', 'checking', 'ready', 'posting'].includes(r.state);
  const recent = await pool.query(`${RUN_SQL} WHERE r.state IN ('posted', 'rehearsed', 'scheduled') ORDER BY r.created_at DESC LIMIT 7`);
  const maker = await pool.query(`SELECT max(last_seen_at) AS seen, coalesce(bool_or(last_seen_at > now() - interval '3 minutes'), false) AS online FROM makers WHERE revoked_at IS NULL`);
  const songs = await pool.query(
    `SELECT count(*) FILTER (WHERE status = 'ready' AND kind = 'phonk' AND last_used_at IS NULL)::int AS unused,
            count(*) FILTER (WHERE status = 'ready' AND kind = 'phonk')::int AS phonk, count(*) FILTER (WHERE status = 'ready' AND kind = 'background')::int AS background FROM songs`,
  );
  const weeks = await Promise.all(shows.map(week));
  const current = front.rows[0];
  res.json({
    shows: shows.map(showPublic), channels: await channelsPublic(), current: current ? runPublic(current) : null,
    also: front.rows.slice(1).filter(busy).map(runPublic),
    week: weeks[0].map((d, i) => ({ day: d.day, slots: weeks.map((w) => w[i]).filter((x) => x.slot || x.run) })),
    recent: recent.rows.filter((r) => r.id !== current?.id).slice(0, 6).map(runPublic), maker: maker.rows[0], renderer: await workerStatus(), songs: songs.rows[0],
  });
}));

router.get('/runs', h(async (req, res) => {
  const before = req.query.before ? new Date(String(req.query.before)) : null;
  if (before && Number.isNaN(before.getTime())) throw bad('"before" must be a date');
  const { rows } = await pool.query(`${RUN_SQL} WHERE $1::timestamptz IS NULL OR r.created_at < $1 ORDER BY r.created_at DESC LIMIT 24`, [before]);
  res.json({ runs: rows.map(runPublic), next: rows.length === 24 ? rows[23].created_at : null });
}));

router.get('/runs/:id', h(async (req, res) => res.json(runPublic(await getRun(id(req))))));

router.post('/shows/:id/make', h(async (req, res) => {
  const show = await getShow(id(req));
  const busy = await pool.query(`SELECT 1 FROM runs WHERE show_id = $1 AND kind = 'manual' AND state IN ('making', 'rendering', 'checking')`, [show.id]);
  if (busy.rows[0]) throw new HttpError(409, 'busy', 'One is already being made on request');
  const format = show.type === 'chess' && req.body?.format ? String(req.body.format) : null;
  if (format && !FORMATS.includes(format)) throw bad('Unknown style');
  const run = await tx((c) => createRun(c, show, { kind: 'manual', format }));
  res.status(201).json(runPublic(await getRun(run.id)));
}));

const ACTIONS = { skip: skipRun, remake: remakeRun, approve: approveRun, retry: retryRun, repost };
router.post('/runs/:id/:action', h(async (req, res) => {
  const act = Object.hasOwn(ACTIONS, req.params.action) ? ACTIONS[req.params.action] : null;
  if (!act) throw new HttpError(404, 'not_found', 'Not found');
  await act(id(req));
  res.json(runPublic(await getRun(id(req))));
}));

/** Title, description and captions. YouTube is updated even after posting; Instagram and TikTok only use them before. */
router.patch('/runs/:id/words', h(async (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  if (!title || title.length > 100) throw bad('The title must be 1 to 100 characters');
  if (Buffer.byteLength(description) > 4900) throw bad('The description is too long');
  const run = await getRun(id(req));
  const captions = {};
  for (const p of ['instagram', 'tiktok']) {
    const words = req.body?.captions?.[p];
    if (words === undefined) continue;
    if (typeof words !== 'string' || words.length > 2200) throw bad('Captions can be up to 2,200 characters');
    captions[p] = words.trim();
  }
  if (!run.content.title) throw new HttpError(409, 'too_early', 'The words are not written yet');
  const { rows } = await pool.query(
    `SELECT * FROM posts WHERE run_id = $1 AND take = $2 AND platform = 'youtube' AND state NOT IN ('removing', 'removed')`, [run.id, run.take],
  );
  const post = rows[0];
  if (post?.state === 'uploading') throw new HttpError(409, 'uploading', 'It is uploading right now. Try again in a minute.');
  if (post?.external_id) {
    const ch = (await getChannels()).youtube;
    if (ch?.status !== 'connected') throw new HttpError(409, 'not_connected', 'Reconnect YouTube first');
    try {
      await youtube.setWords(await youtube.token(ch), post, { title, description });
    } catch (err) {
      throw new HttpError(502, 'youtube_error', err.message);
    }
  }
  await pool.query('UPDATE runs SET content = content || $2::jsonb, updated_at = now() WHERE id = $1', [run.id, JSON.stringify({ title, description, captions: { ...run.content.captions, ...captions } })]);
  res.json(runPublic(await getRun(run.id)));
}));

// ---- settings ----
function validZone(tz) {
  if (!tz || tz.length > 60) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return /^[A-Za-z]/.test(tz);
  } catch {
    return false;
  }
}
router.get('/shows', h(async (_req, res) => res.json({ shows: (await ensureShows()).map(showPublic), channels: await channelsPublic() })));

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

router.patch('/shows/:id', h(async (req, res) => {
  const b = req.body || {};
  const cur = await getShow(id(req));
  const s = { ...cur, settings: { ...cur.settings } };
  for (const k of ['enabled', 'rehearsal', 'approval']) if (b[k] !== undefined) s[k] = b[k] === true;
  if (b.timezone !== undefined) {
    if (!validZone(b.timezone)) throw bad('Unknown timezone');
    s.timezone = b.timezone;
  }
  for (const [k, col] of [['startTime', 'start_time'], ['postTime', 'post_time']]) {
    if (b[k] === undefined) continue;
    if (!TIME_RE.test(b[k])) throw bad('Times look like 08:00');
    s[col] = b[k];
  }
  if (b.days !== undefined) {
    if (!Array.isArray(b.days) || !b.days.length || !b.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) throw bad('Pick at least one day');
    s.days = [...new Set(b.days)].sort();
  }
  const set = b.settings || {};
  if (set.themes !== undefined) s.settings.themes = (Array.isArray(set.themes) ? set.themes : []).filter((t) => THEMES.includes(t));
  if (set.formats !== undefined) s.settings.formats = (Array.isArray(set.formats) ? set.formats : []).filter((f) => FORMATS.includes(f));
  if (set.topUp !== undefined) s.settings.topUp = set.topUp === true;
  if (set.platforms !== undefined) {
    const allowed = cur.type === 'opening' ? ['youtube'] : PLATFORMS;
    s.settings.platforms = allowed.filter((p) => Array.isArray(set.platforms) && set.platforms.includes(p));
    if (!s.settings.platforms.length) throw bad('Pick at least one place to post');
  }
  if (set.queue !== undefined) {
    const q = (Array.isArray(set.queue) ? set.queue : []).map((x) => String(x).trim()).filter(Boolean);
    if (q.length > 50 || q.some((x) => x.length > 100)) throw bad('Up to 50 openings, 100 characters each');
    s.settings.queue = [...new Set(q)];
  }
  if (set.voice !== undefined) {
    if (!/^([A-Za-z0-9]{15,40})?$/.test(set.voice)) throw bad('That is not an ElevenLabs voice ID');
    s.settings.voice = set.voice;
  }
  if (set.handle !== undefined) {
    if (!/^(@[\w.-]{1,30})?$/.test(set.handle)) throw bad('The handle looks like @name');
    s.settings.handle = set.handle;
  }
  if (set.hashtags !== undefined) {
    const tags = (Array.isArray(set.hashtags) ? set.hashtags : []).map((t) => `#${String(t).replace(/^#+/, '')}`);
    if (tags.length > 10 || !tags.every((t) => /^#[\p{L}\p{N}_]{1,40}$/u.test(t))) throw bad('Use up to 10 hashtags, letters and numbers only');
    s.settings.hashtags = tags;
  }
  if (set.notifyUrl !== undefined) {
    const url = String(set.notifyUrl).trim();
    if (url) {
      try {
        await assertPublicUrl(url);
      } catch (err) {
        throw bad(`Alert address rejected: ${err.message}`);
      }
    }
    s.settings.notifyUrl = url;
  }
  const { rows } = await pool.query(
    `UPDATE shows SET enabled = $2, enabled_at = CASE WHEN $2 AND NOT enabled THEN now() ELSE enabled_at END, rehearsal = $3, approval = $4,
            timezone = $5, start_time = $6, post_time = $7, days = $8, settings = $9 WHERE id = $1 RETURNING *`,
    [s.id, s.enabled, s.rehearsal, s.approval, s.timezone, s.start_time, s.post_time, s.days, s.settings],
  );
  res.json(showPublic(rows[0]));
}));

// ---- songs ----
router.get('/songs', h(async (_req, res) => {
  const { rows } = await pool.query(`SELECT * FROM songs ORDER BY status = 'rejected', last_used_at NULLS FIRST, created_at DESC LIMIT 500`);
  res.json({
    reuseDays: REUSE_DAYS,
    songs: rows.map((s) => ({ id: s.id, query: s.query, title: s.title, artist: s.artist, kind: s.kind, status: s.status, reason: s.reason, info: s.info, source: s.source, lastUsedAt: s.last_used_at })),
  });
}));
router.post('/songs', h(async (req, res) => {
  const kind = req.body?.kind === 'background' ? 'background' : 'phonk';
  const lines = String(req.body?.songs || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) throw bad('Type at least one song');
  if (lines.length > 50 || lines.some((l) => l.length > 200)) throw bad('Up to 50 songs at a time, 200 characters each');
  for (const l of lines) {
    if (/^[a-z]+:/i.test(l) && !/^https:\/\/((www|music|m)\.)?(youtube\.com|youtu\.be)\//i.test(l)) throw bad(`Links must be YouTube or YouTube Music links: ${l}`);
  }
  let added = 0;
  await tx(async (c) => {
    for (const l of lines) if (await addSong(c, l, 'owner', kind)) added++;
  });
  res.status(201).json({ added, skipped: lines.length - added });
}));
router.post('/songs/:id/recheck', h(async (req, res) => {
  await tx(async (c) => {
    const { rowCount } = await c.query(`UPDATE songs SET status = 'new', reason = NULL WHERE id = $1 AND status = 'rejected'`, [id(req)]);
    if (!rowCount) throw new HttpError(409, 'not_rejected', 'Only a rejected song can be checked again');
    await addTask(c, { kind: 'song', songId: id(req) });
  });
  res.json({ ok: true });
}));
router.delete('/songs/:id', h(async (req, res) => {
  await pool.query('DELETE FROM songs WHERE id = $1', [id(req)]);
  res.json({ ok: true });
}));

// ---- channels ----
const platform = (req) => {
  if (!PLATFORMS.includes(req.params.platform)) throw new HttpError(404, 'not_found', 'Not found');
  return req.params.platform;
};
router.get('/channels', h(async (_req, res) => {
  const channels = await channelsPublic();
  res.json({ channels: PLATFORMS.map((p) => ({
    platform: p, name: NAMES[p], configured: connector(p).configured(), drafts: draftsOnly(p),
    channel: channels[p],
  })) });
}));
router.post('/channels/:platform/connect', h(async (req, res) => {
  const p = platform(req);
  if (!connector(p).configured()) throw new HttpError(503, 'not_configured', `The ${NAMES[p]} app is not set up on the server yet`);
  res.json({ url: await startConnect(p) });
}));
router.delete('/channels/:platform', h(async (req, res) => {
  const p = platform(req);
  const ch = (await getChannels())[p];
  if (ch) {
    await adapterOf(ch).revoke(ch);
    await pool.query('DELETE FROM channels WHERE id = $1', [ch.id]);
  }
  res.json({ ok: true });
}));

export default router;
