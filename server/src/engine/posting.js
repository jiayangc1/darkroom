// Takes ready runs to every connected channel. Each step is saved before the next, so a crash never posts twice.
import { randomUUID } from 'node:crypto';
import { pool, tx } from '../db.js';
import * as youtube from './youtube.js';
import * as instagram from './instagram.js';
import * as tiktok from './tiktok.js';
import * as zernio from './zernio.js';
import { encrypt } from './secrets.js';
import { advance, LATE_HOURS, titleOf } from './runs.js';
import { giveUp, NAMES, settleRun } from './posts.js';
import { PlatformError } from './platform-error.js';
import { notify } from './notify.js';

export const PLATFORMS = Object.keys(NAMES);
const ADAPTERS = { youtube, instagram, tiktok };
/** What connects a platform from now on. */
export const connector = (platform) => (platform === 'tiktok' && zernio.configured() ? zernio : ADAPTERS[platform]);
/** What works with a channel that is already connected. */
export const adapterOf = (channel) => (zernio.owns(channel) ? zernio : ADAPTERS[channel.platform]);
/** Whether videos sent there wait for the owner to post them. */
export const draftsOnly = (platform, channel) => platform === 'tiktok' && (channel ? adapterOf(channel) : connector(platform)) === tiktok;
const MAX_TRIES = 6;

export const getChannels = async () => Object.fromEntries((await pool.query('SELECT * FROM channels')).rows.map((c) => [c.platform, c]));

export async function saveChannel(platform, c) {
  await pool.query(
    `INSERT INTO channels (id, platform, external_id, title, token, token_expires_at) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (platform) DO UPDATE SET external_id = $3, title = $4, token = $5, token_expires_at = $6, status = 'connected', error = NULL, connected_at = now()`,
    [randomUUID(), platform, c.externalId, c.title, encrypt(c.token), c.expiresAt],
  );
}

/** Ready runs become one post per channel, or are held when they can't go out. */
export async function startPosts() {
  const { rows } = await pool.query(
    `SELECT r.*, s.rehearsal, s.settings, r.post_at + $1 * interval '1 hour' < now() AS too_late
       FROM runs r JOIN shows s ON s.id = r.show_id WHERE r.state = 'ready' ORDER BY r.created_at`,
    [LATE_HOURS],
  );
  const channels = rows.length ? await getChannels() : {};
  for (const run of rows) {
    const hold = (reason) => advance(null, run.id, run.take, ['ready'], 'held', { reason });
    // Rehearsals only go to YouTube, the one place a video can stay private.
    const wanted = (run.rehearsal ? ['youtube'] : run.settings.platforms || ['youtube']).filter((p) => channels[p]);
    const working = wanted.filter((p) => channels[p].status === 'connected');
    if (!wanted.length && run.rehearsal) await advance(null, run.id, run.take, ['ready'], 'rehearsed');
    else if (!wanted.length) await hold('No channel is connected');
    else if (!working.length) await hold(`${wanted.map((p) => NAMES[p]).join(' and ')} needs to be reconnected`);
    else if (!run.rehearsal && run.too_late) await hold(`It was ready more than ${LATE_HOURS} hours after its posting time`);
    else {
      const publishAt = run.rehearsal ? null : run.post_at || new Date();
      await tx(async (c) => {
        if (!(await advance(c, run.id, run.take, ['ready'], 'posting'))) return;
        for (const p of wanted) {
          const ok = working.includes(p);
          await c.query(
            `INSERT INTO posts (id, run_id, take, platform, channel_ext_id, rehearsal, publish_at, next_at, state, error) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
             ON CONFLICT (run_id, take, platform) DO UPDATE SET publish_at = excluded.publish_at, next_at = excluded.next_at, rehearsal = excluded.rehearsal,
               channel_ext_id = excluded.channel_ext_id, attempts = 0, error = excluded.error,
               upload_session = CASE WHEN posts.platform = 'youtube' THEN posts.upload_session END,
               state = CASE WHEN excluded.state = 'failed' THEN 'failed' WHEN posts.external_id IS NOT NULL THEN 'uploaded' ELSE 'pending' END
               WHERE posts.state = 'failed'`,
            [randomUUID(), run.id, run.take, p, channels[p].external_id, run.rehearsal, publishAt, publishAt ? adapterOf(channels[p]).startAt(publishAt) : new Date(),
              ok ? 'pending' : 'failed', ok ? null : 'It needs to be reconnected'],
          );
        }
      });
      await settleRun(run.id, run.take);
    }
  }
}

/** Try the platforms that failed again. */
export async function repost(runId) {
  const { rows } = await pool.query(
    `UPDATE posts p SET state = CASE WHEN p.external_id IS NOT NULL AND p.platform = 'youtube' THEN 'uploaded' ELSE 'pending' END, attempts = 0, next_at = now(), error = NULL,
            upload_session = CASE WHEN p.platform = 'youtube' THEN p.upload_session END
       FROM runs r WHERE r.id = p.run_id AND r.take = p.take AND p.run_id = $1 AND p.state = 'failed' AND r.state IN ('posted', 'posting', 'scheduled') RETURNING p.take`,
    [runId],
  );
  if (rows[0]) await settleRun(runId, rows[0].take);
  return rows.length;
}

/** One pass over posts that have something to do. */
export async function workPosts() {
  const { rows } = await pool.query(
    `SELECT p.*, r.content, r.show_id, j.output_path, j.output_url, j.output_bytes
       FROM posts p JOIN runs r ON r.id = p.run_id LEFT JOIN jobs j ON j.id = r.job_id
      WHERE p.next_at <= now() AND (p.state IN ('pending', 'uploading', 'uploaded', 'scheduled', 'inbox', 'removing')
         OR (p.state = 'published' AND p.channel_ext_id LIKE 'zernio:%')) -- live, waiting for its address
      ORDER BY p.publish_at NULLS FIRST, p.created_at LIMIT 10`,
  );
  if (!rows.length) return;
  for (const post of rows) {
    const channel = (await getChannels())[post.platform]; // read each time: a refresh may have replaced its login
    if (!channel || channel.status !== 'connected' || channel.external_id !== post.channel_ext_id) {
      if (post.state === 'published' || (post.state === 'inbox' && channel?.status === 'connected')) {
        await pool.query(`UPDATE posts SET next_at = 'infinity' WHERE id = $1`, [post.id]); // out already, through a login we no longer have
      } else if (['removing', 'inbox'].includes(post.state)) {
        await pool.query(`UPDATE posts SET next_at = now() + interval '10 minutes', error = $2 WHERE id = $1`, [post.id, `${NAMES[post.platform]} is not connected`]);
      } else await giveUp(post, channel ? 'It needs to be reconnected to the same account' : 'It is not connected');
      continue;
    }
    const adapter = adapterOf(channel);
    try {
      await adapter.steps[post.state](await adapter.token(channel), post);
      await settleRun(post.run_id, post.take);
    } catch (err) {
      await postFailed(channel, post, err);
    }
  }
}

async function postFailed(channel, post, err) {
  console.error(`[engine] ${post.platform} post ${post.id} (${post.state}): ${err.message}`);
  if (err.reconnect) {
    await pool.query(`UPDATE channels SET status = 'reconnect', error = $2 WHERE id = $1`, [channel.id, err.message.slice(0, 300)]);
    return; // the next pass settles the run and sends the alert
  }
  // Re-read: the step may have moved the post on before failing.
  const { rows } = await pool.query(
    `UPDATE posts SET attempts = attempts + 1, next_at = now() + least(30, power(2, attempts)) * interval '1 minute', error = $2 WHERE id = $1 RETURNING *`,
    [post.id, err.message.slice(0, 500)],
  );
  const again = (err instanceof PlatformError ? err.retryable : true) && rows[0].attempts < MAX_TRIES;
  if (again) return;
  if (['inbox', 'published'].includes(rows[0].state)) await pool.query(`UPDATE posts SET next_at = 'infinity' WHERE id = $1`, [post.id]);
  else if (rows[0].state === 'removing') {
    await pool.query(`UPDATE posts SET next_at = now() + interval '6 hours' WHERE id = $1`, [post.id]);
    notify(post.show_id, `**Could not remove a skipped video from ${NAMES[post.platform]}:** ${titleOf(post)}. Check it there yourself. ${err.message}`);
  } else await giveUp(rows[0], err.message);
}
