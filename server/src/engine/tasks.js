// Work for the maker: claiming, leases, and what each finished task does to its run.
import { randomUUID } from 'node:crypto';
import { mkdir, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import config, { accountLimits } from '../config.js';
import { HttpError, hashToken, newToken } from '../auth.js';
import { pool, tx } from '../db.js';
import bunny from '../bunny.js';
import { inspectBundle } from '../bundle-inspect.js';
import { receiveRaw } from '../upload-spool.js';
import { cancelJob, submitFromUpload, UUID_RE } from '../jobs/service.js';
import { addTask, advance, engineAccount } from './runs.js';

const LEASE_SEC = 120;
const MAX_ATTEMPTS = 3;
export const REUSE_DAYS = 30;
const lost = () => new HttpError(409, 'not_owner', 'This maker no longer holds the task');

/** How each kind of show is made: its music, how it renders, and what the maker must report. */
const TYPES = {
  // Edits are heavy on the GPU and the Mac also runs local AI models, so they get two tabs. Lessons are light.
  chess: { songs: 'phonk', composition: 'ChessEdit', render: { codec: 'h264', crf: 17, jpegQuality: 96, colorSpace: 'bt709', maxTabs: 2 } },
  opening: { songs: 'background', composition: 'ChessOpening', render: { codec: 'h264', crf: 18, jpegQuality: 94, colorSpace: 'bt709', maxTabs: 4 } },
};

/**
 * Songs to try, best first: never used, then the one used longest ago. An edit's song rests for 30 days;
 * background music may come back whenever it is that track's turn.
 */
async function songChoices(kind) {
  const { rows } = await pool.query(
    `SELECT id, query, title, artist, kind FROM songs
      WHERE status = 'ready' AND kind = $2 AND (kind = 'background' OR last_used_at IS NULL OR last_used_at < now() - $1 * interval '1 day')
      ORDER BY last_used_at NULLS FIRST, CASE WHEN kind = 'background' THEN created_at END, random() LIMIT 3`,
    [REUSE_DAYS, kind],
  );
  return rows;
}

async function payload(task) {
  const out = { id: task.id, kind: task.kind, attempt: task.attempts };
  if (task.kind === 'song') {
    const { rows } = await pool.query('SELECT id, query, kind FROM songs WHERE id = $1', [task.song_id]);
    return { ...out, song: rows[0] };
  }
  if (task.kind === 'topup') {
    const { rows } = await pool.query('SELECT query, title, artist, status FROM songs WHERE kind = $1 ORDER BY created_at DESC LIMIT 400', [task.song_kind]);
    return { ...out, songKind: task.song_kind, known: rows, want: task.song_kind === 'background' ? 6 : 8 };
  }
  const { rows } = await pool.query(
    `SELECT r.id, r.take, r.content, r.show_id, s.type, s.settings, j.output_url, j.video
       FROM runs r JOIN shows s ON s.id = r.show_id LEFT JOIN jobs j ON j.id = r.job_id WHERE r.id = $1`,
    [task.run_id],
  );
  const r = rows[0];
  const base = { ...out, type: r.type, run: { id: r.id, take: r.take }, settings: r.settings };
  if (task.kind === 'check') return { ...base, videoUrl: r.output_url, video: r.video, content: r.content };
  const history = await pool.query(
    `SELECT to_char(created_at, 'YYYY-MM-DD') AS date, song, artist, position, fen, theme, format, title FROM show_history WHERE show_id = $1 ORDER BY id`,
    [r.show_id],
  );
  return { ...base, history: history.rows, format: r.content?.format || null, songs: await songChoices(TYPES[r.type].songs) };
}

/** Take the next task. Videos come before song work. */
export async function claimTask(makerId) {
  const { rows } = await pool.query(
    `UPDATE maker_tasks SET status = 'running', maker_id = $1, attempts = attempts + 1, lease_expires_at = now() + $2 * interval '1 second'
      WHERE id = (SELECT id FROM maker_tasks WHERE status = 'queued' AND not_before <= now()
                   ORDER BY kind IN ('song', 'topup'), created_at FOR UPDATE SKIP LOCKED LIMIT 1)
      RETURNING *`,
    [makerId, LEASE_SEC],
  );
  return rows[0] ? payload(rows[0]) : null;
}

export async function ownedTask(makerId, id) {
  const { rows } = await pool.query(`SELECT * FROM maker_tasks WHERE id = $1 AND maker_id = $2 AND status = 'running'`, [id, makerId]);
  if (!rows[0]) throw lost();
  return rows[0];
}

/** Heartbeat, with an optional step update shown on the dashboard. */
export async function progress(task, { step, state, detail }) {
  await pool.query(`UPDATE maker_tasks SET lease_expires_at = now() + $2 * interval '1 second' WHERE id = $1 AND status = 'running'`, [task.id, LEASE_SEC]);
  if (step && task.run_id) {
    await pool.query(
      `UPDATE runs SET steps = jsonb_set(steps, ARRAY[$3], $4::jsonb), updated_at = now() WHERE id = $1 AND take = $2`,
      [task.run_id, task.take, step, JSON.stringify({ state, detail: detail || null, at: new Date().toISOString() })],
    );
  }
}

/** Store the run's bundle as an unclaimed upload, which the sweeper removes if the run never uses it. */
export async function receiveBundle(req, task) {
  const acct = await engineAccount();
  const limits = accountLimits(acct);
  await mkdir(config.uploadDir, { recursive: true });
  const { spool } = await receiveRaw(req, limits.bundleMaxBytes);
  try {
    const info = await inspectBundle(spool, limits);
    const { size } = await stat(spool);
    const id = randomUUID();
    const bundlePath = `bundles/${acct.id}/upload-${id}.tar.gz`;
    await bunny.putFile(bundlePath, spool);
    await pool.query(
      `INSERT INTO uploads (id, account_id, token_hash, status, bundle_path, bytes, remotion_version, expires_at)
       VALUES ($1, $2, $3, 'received', $4, $5, $6, now() + interval '1 hour')`,
      [id, acct.id, hashToken(newToken('dru_')), bundlePath, size, info.remotionVersion],
    );
    await pool.query('UPDATE maker_tasks SET upload_id = $2 WHERE id = $1', [task.id, id]);
  } finally {
    await unlink(spool).catch(() => {});
  }
}

const finish = async (c, task) => {
  const { rowCount } = await c.query(`UPDATE maker_tasks SET status = 'done', finished_at = now(), error = NULL WHERE id = $1 AND status = 'running'`, [task.id]);
  if (!rowCount) throw lost();
};
const safeName = (v) => (typeof v === 'string' && /^[\w.-]{1,100}$/.test(v) ? v : '');
/** Store a base64 JPEG from the maker. Returns its storage path, or null: a missing picture never stops a video. */
async function storeImage(b64, remote) {
  if (typeof b64 !== 'string' || !b64 || b64.length > 2_700_000) return null;
  const local = path.join(config.uploadDir, `${randomUUID()}.jpg`);
  try {
    await mkdir(config.uploadDir, { recursive: true });
    await writeFile(local, Buffer.from(b64, 'base64'));
    await bunny.putFile(remote, local);
    return remote;
  } catch (err) {
    console.error(`[engine] image not stored: ${err.message}`);
    return null;
  } finally {
    await unlink(local).catch(() => {});
  }
}
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

async function completeMake(task, r) {
  if (!task.upload_id) throw new HttpError(409, 'no_bundle', 'Upload the bundle first');
  const { rows: shows } = await pool.query('SELECT s.* FROM runs r JOIN shows s ON s.id = r.show_id WHERE r.id = $1', [task.run_id]);
  const type = TYPES[shows[0].type];
  const content = {
    title: str(r.title, 100), description: str(r.description, 4900), screenTitle: str(r.screenTitle, 80),
    song: str(r.song, 200), artist: str(r.artist, 200), position: safeName(r.position), credit: str(r.credit, 300), fen: str(r.fen, 120),
    theme: str(r.theme, 40), format: safeName(r.format) || null, line: str(r.line, 400), length: Number(r.length) || null, wordsBy: r.wordsBy === 'claude' ? 'claude' : 'template', note: str(r.note, 300) || null,
  };
  if (!content.title || !content.position) throw new HttpError(400, 'bad_request', 'title and position are required');
  const thumb = await storeImage(r.thumbnail, `posters/${task.run_id}-${task.take}-thumb.jpg`);
  if (thumb) content.thumbPath = thumb;
  const cover = await storeImage(r.cover, `posters/${task.run_id}-${task.take}-cover.jpg`);
  if (cover) content.coverUrl = bunny.cdnUrl(cover);
  const captions = { instagram: str(r.captions?.instagram, 2200), tiktok: str(r.captions?.tiktok, 2200) };
  if (captions.instagram && captions.tiktok) content.captions = captions;
  const songIds = (Array.isArray(r.songIds) ? r.songIds : []).filter((s) => UUID_RE.test(s)).slice(0, 5);
  const job = await submitFromUpload(await engineAccount(), {
    uploadId: task.upload_id, composition: type.composition, inputProps: {}, webhookUrl: null,
    renderOptions: type.render,
  });
  try {
    await tx(async (c) => {
      await finish(c, task);
      const { rows } = await c.query(
        `UPDATE runs SET state = 'rendering', content = $3, song_id = (SELECT id FROM songs WHERE id = $4), job_id = $5, updated_at = now()
          WHERE id = $1 AND take = $2 AND state = 'making' RETURNING show_id`,
        [task.run_id, task.take, content, songIds[0] || null, job.id],
      );
      if (!rows[0]) throw lost();
      await c.query(
        `INSERT INTO show_history (show_id, run_id, take, song, artist, position, fen, theme, title, format)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (run_id, take) DO NOTHING`,
        [rows[0].show_id, task.run_id, task.take, content.song, content.artist, content.position, content.fen, content.theme, content.screenTitle, content.format],
      );
      await c.query('UPDATE songs SET last_used_at = now() WHERE id = ANY($1)', [songIds]);
      // An opening asked for by name is done; take it off the list.
      if (r.fromQueue) await c.query(`UPDATE shows SET settings = jsonb_set(settings, '{queue}', (settings->'queue') - $2::text) WHERE id = $1`, [rows[0].show_id, str(r.fromQueue, 200)]);
    });
  } catch (err) {
    await cancelJob(null, job.id).catch(() => {}); // skipped or remade while we were submitting
    throw err;
  }
}

async function completeCheck(task, r) {
  const problems = Array.isArray(r.problems) ? r.problems.map((p) => str(p, 300)).filter(Boolean).slice(0, 8) : [];
  const poster = await storeImage(r.poster, `posters/${task.run_id}-${task.take}.jpg`);
  const posterUrl = poster ? bunny.cdnUrl(poster) : null;
  await tx(async (c) => {
    await finish(c, task);
    await c.query('UPDATE runs SET poster_url = coalesce($3, poster_url) WHERE id = $1 AND take = $2', [task.run_id, task.take, posterUrl]);
    const { rows } = await c.query(`SELECT r.kind, r.content->>'note' AS note, s.rehearsal, s.approval FROM runs r JOIN shows s ON s.id = r.show_id WHERE r.id = $1`, [task.run_id]);
    const s = rows[0];
    let reason = null;
    if (r.ok !== true) reason = `The check found a problem: ${problems.join('; ') || 'it could not be completed'}`;
    else if (!s.rehearsal && s.note) reason = s.note;
    else if (!s.rehearsal && s.approval) reason = 'Every video waits for your approval';
    else if (!s.rehearsal && s.kind === 'manual') reason = 'Made on request, so it posts when you approve it';
    if (!(await advance(c, task.run_id, task.take, ['checking'], reason ? 'held' : 'ready', { reason }))) throw lost();
  });
}

async function completeSong(task, r) {
  await tx(async (c) => {
    await finish(c, task);
    await c.query('UPDATE songs SET status = $2, reason = $3, title = $4, artist = $5, info = $6 WHERE id = $1', [
      task.song_id, r.usable === true ? 'ready' : 'rejected', str(r.reason, 300) || null, str(r.title, 200) || null, str(r.artist, 200) || null,
      { bpm: Number(r.bpm) || null, drops: Number(r.drops) || null, duration: Number(r.duration) || null },
    ]);
  });
}

async function completeTopup(task, r) {
  await tx(async (c) => {
    await finish(c, task);
    for (const q of (Array.isArray(r.songs) ? r.songs : []).map((s) => str(s, 200)).filter(Boolean).slice(0, 12)) await addSong(c, q, 'auto', task.song_kind);
  });
}

/** Add a song and queue its analysis. Returns null if it is already listed. */
export async function addSong(c, query, source, kind = 'phonk') {
  const { rows } = await c.query(
    `INSERT INTO songs (id, query, source, kind) VALUES ($1, $2, $3, $4) ON CONFLICT (lower(query)) DO NOTHING RETURNING *`,
    [randomUUID(), query, source, kind],
  );
  if (rows[0]) await addTask(c, { kind: 'song', songId: rows[0].id });
  return rows[0] || null;
}

const COMPLETE = { make: completeMake, check: completeCheck, song: completeSong, topup: completeTopup };
export const completeTask = (task, result) => COMPLETE[task.kind](task, result && typeof result === 'object' ? result : {});

/** A task gave up or its maker vanished: queue it again, or after three tries settle what it was for. */
export async function failTask(c, task, message, retryable) {
  const error = str(message, 1000) || 'The maker stopped unexpectedly';
  const again = retryable && task.attempts < MAX_ATTEMPTS;
  const { rowCount } = await c.query(
    `UPDATE maker_tasks SET status = $2, error = $3, lease_expires_at = NULL,
            not_before = now() + $4 * interval '1 minute', finished_at = CASE WHEN $2 = 'failed' THEN now() END
      WHERE id = $1 AND status = 'running'`,
    [task.id, again ? 'queued' : 'failed', error, task.attempts],
  );
  if (!rowCount || again) return;
  if (task.run_id) await advance(c, task.run_id, task.take, ['making', 'checking'], 'failed', { error });
  else if (task.song_id) await c.query(`UPDATE songs SET status = 'rejected', reason = $2 WHERE id = $1`, [task.song_id, error.slice(0, 300)]);
}

export async function expireTasks(c) {
  const { rows } = await c.query(`SELECT * FROM maker_tasks WHERE status = 'running' AND lease_expires_at < now()`);
  for (const t of rows) await failTask(c, t, 'The maker stopped responding', true);
}
