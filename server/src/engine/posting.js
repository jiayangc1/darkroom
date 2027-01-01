// Takes ready runs to YouTube. Each step is saved before the next, so a crash never posts twice.
import { randomUUID } from 'node:crypto';
import { pool, tx } from '../db.js';
import * as yt from './youtube.js';
import { decrypt, encrypt } from './secrets.js';
import { advance, LATE_HOURS, titleOf } from './runs.js';
import { notify } from './notify.js';

const MAX_TRIES = 6;
export const getChannel = async () => (await pool.query(`SELECT * FROM channels WHERE platform = 'youtube'`)).rows[0] || null;
const setPost = (id, from, sets, params = []) =>
  pool.query(`UPDATE posts SET ${sets} WHERE id = $1 AND state = ANY($2) RETURNING *`, [id, from, ...params]).then((r) => r.rows[0] || null);

/** Ready runs become posts, or are held when they can't go out. */
export async function startPosts() {
  const { rows } = await pool.query(
    `SELECT r.*, s.rehearsal, r.post_at + $1 * interval '1 hour' < now() AS too_late
       FROM runs r JOIN shows s ON s.id = r.show_id WHERE r.state = 'ready' ORDER BY r.created_at`,
    [LATE_HOURS],
  );
  const channel = rows.length ? await getChannel() : null;
  for (const run of rows) {
    const hold = (reason) => advance(null, run.id, run.take, ['ready'], 'held', { reason });
    if (!channel) {
      if (run.rehearsal) await advance(null, run.id, run.take, ['ready'], 'rehearsed');
      else await hold('YouTube is not connected');
    } else if (channel.status !== 'connected') await hold('YouTube needs to be reconnected');
    else if (!run.rehearsal && run.too_late) await hold(`It was ready more than ${LATE_HOURS} hours after its posting time`);
    else {
      await tx(async (c) => {
        if (!(await advance(c, run.id, run.take, ['ready'], 'posting'))) return;
        await c.query(
          `INSERT INTO posts (id, run_id, take, platform, channel_ext_id, rehearsal, publish_at) VALUES ($1, $2, $3, 'youtube', $4, $5, $6)
           ON CONFLICT (run_id, take, platform) DO UPDATE SET publish_at = excluded.publish_at, rehearsal = excluded.rehearsal,
             channel_ext_id = excluded.channel_ext_id, attempts = 0, next_at = now(), error = NULL,
             state = CASE WHEN posts.external_id IS NULL THEN 'pending' ELSE 'uploaded' END WHERE posts.state = 'failed'`,
          [randomUUID(), run.id, run.take, channel.external_id, run.rehearsal, run.rehearsal ? null : run.post_at || new Date()],
        );
      });
    }
  }
}

async function upload(token, post, run) {
  const size = Number(run.output_bytes);
  let session = post.upload_session ? decrypt(post.upload_session) : null;
  let id = null;
  if (session) {
    const s = await yt.uploadStatus(session, size);
    if (s.id) id = s.id;
    else if (s.partial) session = null; // never became a video; start over rather than splice
    else if (s.gone) {
      id = await yt.findUploaded(token, post);
      session = null;
    }
  }
  if (!id) {
    if (!run.output_path) throw new yt.YouTubeError('The rendered file is no longer stored', { status: 400 });
    if (!session) {
      session = await yt.openUpload(token, post, run.content, size);
      if (!(await setPost(post.id, ['pending', 'uploading'], `state = 'uploading', upload_session = $3, upload_bytes = $4`, [encrypt(session), size]))) return null;
    }
    id = await yt.sendFile(session, run.output_path, size);
  }
  // A skip during the upload turned this post into 'removing'; it still needs the id to delete the video.
  await pool.query('UPDATE posts SET external_id = $2 WHERE id = $1', [post.id, id]);
  return setPost(post.id, ['pending', 'uploading'], `state = 'uploaded', attempts = 0`);
}

async function release(token, post) {
  const settle = async (state, runState, extra = '') => {
    if (await setPost(post.id, ['uploaded'], `state = '${state}', attempts = 0, error = NULL${extra}`)) await advance(null, post.run_id, post.take, ['posting'], runState);
  };
  if (post.rehearsal) return settle('private', 'rehearsed');
  const at = new Date(post.publish_at);
  if (at.getTime() > Date.now() + 60_000) {
    await yt.setRelease(token, post.external_id, at.toISOString());
    return settle('scheduled', 'scheduled');
  }
  await yt.setRelease(token, post.external_id, null);
  // Confirmed like any other post a little later, once YouTube has processed it.
  return settle('scheduled', 'scheduled', ', publish_at = now()');
}

async function remove(token, post) {
  let id = post.external_id;
  if (!id && post.upload_session) {
    const s = await yt.uploadStatus(decrypt(post.upload_session), Number(post.upload_bytes));
    id = s.id || (s.gone ? await yt.findUploaded(token, post) : null);
  }
  if (id) await yt.deleteVideo(token, id);
  await setPost(post.id, ['removing'], `state = 'removed', external_id = $3, error = NULL`, [id]);
}

/** After the posting time: is it really public? */
async function confirm(token, post) {
  const s = await yt.videoState(token, post.external_id);
  const bad = s.missing ? 'The video is no longer on YouTube' : s.rejection || ['failed', 'rejected', 'deleted'].includes(s.upload) ? `YouTube rejected it (${s.rejection || s.upload})` : null;
  if (bad) return giveUp(post, bad);
  if (s.privacy !== 'public') throw new yt.YouTubeError('YouTube has not made it public yet', { status: 503 });
  const done = await setPost(post.id, ['scheduled'], `state = 'published', published_at = coalesce(publish_at, now()), blocked = $3, error = NULL`, [s.blocked]);
  if (!done) return undefined;
  const run = await advance(null, post.run_id, post.take, ['scheduled', 'posting'], 'posted');
  if (run && s.blocked) notify(run.show_id, `**Posted, but limited:** ${titleOf(run)}. ${s.blocked}.`);
  return undefined;
}

async function giveUp(post, error) {
  await setPost(post.id, [post.state], `state = 'failed', error = $3`, [error]);
  await advance(null, post.run_id, post.take, ['posting', 'scheduled'], 'held', { reason: error });
}

const STEP = { pending: upload, uploading: upload, uploaded: release, scheduled: confirm, removing: remove };

/** One pass over posts that have something to do. */
export async function workPosts() {
  const { rows } = await pool.query(
    `SELECT p.*, r.content, j.output_path, j.output_bytes FROM posts p JOIN runs r ON r.id = p.run_id LEFT JOIN jobs j ON j.id = r.job_id
      WHERE p.next_at <= now() AND (p.state IN ('pending', 'uploading', 'uploaded', 'removing')
         OR (p.state = 'scheduled' AND p.publish_at < now() - interval '2 minutes'))
      ORDER BY p.created_at LIMIT 10`,
  );
  if (!rows.length) return;
  const channel = await getChannel();
  for (const post of rows) {
    if (!channel || channel.status !== 'connected' || channel.external_id !== post.channel_ext_id) {
      if (post.state === 'removing') {
        // Nothing can be deleted without the login; try again when it is back.
        await pool.query(`UPDATE posts SET next_at = now() + interval '10 minutes', error = 'YouTube is not connected' WHERE id = $1`, [post.id]);
      } else await giveUp(post, channel ? 'YouTube needs to be reconnected to the same channel' : 'YouTube is not connected');
      continue;
    }
    try {
      const token = await yt.accessToken(channel);
      const next = await STEP[post.state](token, post, post);
      if (next?.state === 'uploaded') await release(token, next);
    } catch (err) {
      await postFailed(channel, post, err);
    }
  }
}

async function postFailed(channel, post, err) {
  console.error(`[engine] post ${post.id} (${post.state}): ${err.message}`);
  if (err.reconnect) {
    await pool.query(`UPDATE channels SET status = 'reconnect', error = $2 WHERE id = $1`, [channel.id, err.message.slice(0, 300)]);
    return; // the next pass holds the run and sends the alert
  }
  // Re-read: the step may have moved the post on before failing.
  const { rows } = await pool.query(
    `UPDATE posts SET attempts = attempts + 1, next_at = now() + least(30, power(2, attempts)) * interval '1 minute', error = $2 WHERE id = $1 RETURNING *`,
    [post.id, err.message.slice(0, 500)],
  );
  const retry = err instanceof yt.YouTubeError ? err.retryable : true;
  if (rows[0].state === 'removing') {
    if (!retry || rows[0].attempts >= MAX_TRIES) {
      await pool.query(`UPDATE posts SET next_at = now() + interval '6 hours' WHERE id = $1`, [post.id]);
      const { rows: r } = await pool.query('SELECT show_id, content FROM runs WHERE id = $1', [post.run_id]);
      notify(r[0].show_id, `**Could not remove a skipped video from YouTube:** ${titleOf(r[0])}. Check it in YouTube Studio. ${err.message}`);
    }
  } else if (!retry || rows[0].attempts >= MAX_TRIES) await giveUp(rows[0], err.message);
}
