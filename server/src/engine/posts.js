// Shared by every platform: moving a post between states and working out what that means for its run.
import { pool } from '../db.js';
import { advance, titleOf } from './runs.js';
import { notify } from './notify.js';

export const NAMES = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok' };
/** What goes under the video on Instagram and TikTok: words written for that platform, else the title and description. Both allow 2,200 characters. */
export const captionFor = (platform, c) => (c.captions?.[platform] || `${c.title}\n\n${c.description || ''}`).trim().slice(0, 2200);

const ACTIVE = ['pending', 'uploading', 'uploaded', 'scheduled'];
const GOOD = ['published', 'private', 'inbox'];

/** Move a post, only from `from`. `sets` is extra SQL using $4 onwards. Returns the row, or null if it had moved on. */
export async function movePost(post, from, to, sets = '', params = []) {
  const { rows } = await pool.query(
    `UPDATE posts SET state = $3, attempts = 0, error = NULL${sets ? `, ${sets}` : ''} WHERE id = $1 AND state = ANY($2) RETURNING *`,
    [post.id, from, to, ...params],
  );
  return rows[0] || null;
}

/** Bring a run's state in line with its posts. Returns the new state. */
export async function settleRun(runId, take) {
  const { rows } = await pool.query(
    `SELECT state, rehearsal, error, platform, publish_at > now() + interval '1 minute' AS ahead FROM posts WHERE run_id = $1 AND take = $2 AND state NOT IN ('removing', 'removed')`,
    [runId, take],
  );
  if (!rows.length) return null;
  const active = rows.filter((p) => ACTIVE.includes(p.state));
  const from = ['posting', 'scheduled', 'posted'];
  if (active.length) {
    const waiting = active.every((p) => p.state === 'scheduled' || (p.ahead && p.platform !== 'youtube'));
    const to = waiting ? 'scheduled' : 'posting';
    await advance(null, runId, take, from.filter((s) => s !== to), to);
    return to;
  }
  if (rows.some((p) => GOOD.includes(p.state))) {
    const to = rows[0].rehearsal ? 'rehearsed' : 'posted';
    await advance(null, runId, take, from.filter((s) => s !== to), to);
    return to;
  }
  await advance(null, runId, take, from, 'held', { reason: rows.map((p) => `${NAMES[p.platform]}: ${p.error}`).join('. ') });
  return 'held';
}

/** Stop trying. If nothing else went out the run is held for the owner; otherwise they get an alert about this platform. */
export async function giveUp(post, error) {
  const { rows } = await pool.query(`UPDATE posts SET state = 'failed', error = $2 WHERE id = $1 AND state NOT IN ('removing', 'removed') RETURNING id`, [post.id, error.slice(0, 500)]);
  if (!rows[0]) return;
  const state = await settleRun(post.run_id, post.take);
  if (state !== 'held') {
    const { rows: r } = await pool.query('SELECT show_id, content FROM runs WHERE id = $1', [post.run_id]);
    notify(r[0].show_id, `**Not posted to ${NAMES[post.platform]}:** ${titleOf(r[0])}. ${error}`);
  }
}
