// Runs: one video from song choice to posted. Every state change goes through here.
import { randomUUID } from 'node:crypto';
import { pool, tx } from '../db.js';
import { HttpError } from '../auth.js';
import { createAccount } from '../accounts.js';
import { cancelJob } from '../jobs/service.js';
import { notify } from './notify.js';

export const FINISHED = ['posted', 'rehearsed', 'skipped', 'failed'];
export const LATE_HOURS = 6;
const gone = () => new HttpError(404, 'not_found', 'Video not found');

/** Renders made by the engine belong to this unbilled account. */
export async function engineAccount() {
  const find = async (c) =>
    (await c.query(`SELECT * FROM accounts WHERE name = 'engine' AND plan = 'internal' AND clerk_user_id IS NULL ORDER BY created_at LIMIT 1`)).rows[0];
  return (await find(pool)) || tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(4246)');
    return (await find(c)) || createAccount(c, { name: 'engine', plan: 'internal' });
  });
}

/** The one chess show, created switched off and in rehearsal. */
export async function ensureShow(timezone = 'UTC') {
  const { rows } = await pool.query('SELECT * FROM shows ORDER BY created_at LIMIT 1');
  if (rows[0]) return rows[0];
  return tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(4247)');
    const again = await c.query('SELECT * FROM shows ORDER BY created_at LIMIT 1');
    if (again.rows[0]) return again.rows[0];
    const made = await c.query(
      `INSERT INTO shows (id, name, timezone, settings) VALUES ($1, 'Chess edits', $2, $3) RETURNING *`,
      [randomUUID(), timezone, { themes: [], handle: '', hashtags: ['#chess', '#phonk', '#shorts'], topUp: true, notifyUrl: '' }],
    );
    return made.rows[0];
  });
}

export async function addTask(c, { kind, runId = null, take = null, songId = null }) {
  await c.query('INSERT INTO maker_tasks (id, kind, run_id, take, song_id) VALUES ($1, $2, $3, $4, $5)', [randomUUID(), kind, runId, take, songId]);
}

/**
 * Start a run. A daily run gets that day's posting slot (the next day's when the posting time is
 * earlier than the start time); a manual one has no slot. Returns null if the day already has a run.
 */
export async function createRun(c, show, { kind, localDate = null }) {
  const { rows } = await c.query(
    `INSERT INTO runs (id, show_id, kind, local_date, post_at)
     SELECT $1::uuid, $2::uuid, $3::text, d.day,
            CASE WHEN $3::text = 'daily' THEN
              ((d.day + CASE WHEN $6::time < $5::time THEN 1 ELSE 0 END) + $6::time) AT TIME ZONE $7::text END
       FROM (SELECT coalesce($4::date, (now() AT TIME ZONE $7::text)::date) AS day) d
     ON CONFLICT (show_id, local_date) WHERE kind = 'daily' DO NOTHING RETURNING *`,
    [randomUUID(), show.id, kind, localDate, show.start_time, show.post_time, show.timezone],
  );
  if (rows[0]) await addTask(c, { kind: 'make', runId: rows[0].id, take: rows[0].take });
  return rows[0] || null;
}

const lockRun = async (c, id) => {
  const { rows } = await c.query('SELECT * FROM runs WHERE id = $1 FOR UPDATE', [id]);
  if (!rows[0]) throw gone();
  return rows[0];
};

/** Abandon the current take: its tasks, its render, and anything it already put on a channel. */
async function dropTake(c, run) {
  await c.query(`UPDATE maker_tasks SET status = 'dropped', finished_at = now() WHERE run_id = $1 AND status IN ('queued', 'running')`, [run.id]);
  await c.query(
    `UPDATE posts SET state = CASE WHEN upload_session IS NULL AND external_id IS NULL THEN 'removed' ELSE 'removing' END,
            next_at = now(), attempts = 0
      WHERE run_id = $1 AND state NOT IN ('removed', 'removing')`,
    [run.id],
  );
}

const cancelRender = async (run) => {
  if (run.job_id) await cancelJob(null, run.job_id).catch(() => {});
};

/** Make a different video for the same slot. */
export async function remakeRun(id) {
  const run = await tx(async (c) => {
    const r = await lockRun(c, id);
    if (r.state === 'posted') throw new HttpError(409, 'already_posted', 'This video is already public');
    await dropTake(c, r);
    await c.query(
      `UPDATE runs SET take = take + 1, state = 'making', steps = '{}', content = '{}', song_id = NULL, job_id = NULL, poster_url = NULL,
              hold_reason = NULL, error = NULL, alerted_at = NULL, updated_at = now() WHERE id = $1`,
      [id],
    );
    await addTask(c, { kind: 'make', runId: id, take: r.take + 1 });
    return r;
  });
  await cancelRender(run);
}

export async function skipRun(id) {
  const run = await tx(async (c) => {
    const r = await lockRun(c, id);
    if (['posted', 'skipped'].includes(r.state)) throw new HttpError(409, 'already_done', `This video is already ${r.state}`);
    await dropTake(c, r);
    await c.query(`UPDATE runs SET state = 'skipped', hold_reason = NULL, updated_at = now() WHERE id = $1`, [id]);
    return r;
  });
  await cancelRender(run);
}

/** Let a held video go out: at its slot if that is still ahead, otherwise now. */
export async function approveRun(id) {
  await tx(async (c) => {
    const r = await lockRun(c, id);
    if (r.state !== 'held') throw new HttpError(409, 'not_waiting', 'This video is not waiting for you');
    await c.query(
      `UPDATE runs SET state = 'ready', hold_reason = NULL, updated_at = now(),
              post_at = CASE WHEN post_at > now() THEN post_at ELSE now() END WHERE id = $1`,
      [id],
    );
  });
}

/** Try a failed run again from where it stopped. The maker still has the steps it finished. */
export async function retryRun(id) {
  await tx(async (c) => {
    const r = await lockRun(c, id);
    if (r.state !== 'failed') throw new HttpError(409, 'not_failed', 'Only a failed video can be retried');
    const { rows } = await c.query(`SELECT 1 FROM jobs WHERE id = $1 AND status = 'done'`, [r.job_id]);
    const kind = rows[0] ? 'check' : 'make';
    await c.query(`UPDATE runs SET state = $2, error = NULL, alerted_at = NULL, updated_at = now() WHERE id = $1`, [id, kind === 'check' ? 'checking' : 'making']);
    await addTask(c, { kind, runId: id, take: r.take });
  });
}

/** Move a run to `to`, only if it is still on this take and in one of `from`. Tells the owner about holds and failures. */
export async function advance(c, runId, take, from, to, { reason = null, error = null } = {}) {
  const { rows } = await (c || pool).query(
    `UPDATE runs SET state = $4, hold_reason = $5, error = $6, updated_at = now()
      WHERE id = $1 AND take = $2 AND state = ANY($3) RETURNING *`,
    [runId, take, from, to, reason, error],
  );
  const run = rows[0] || null;
  if (run && to === 'held') notify(run.show_id, `**Waiting for you:** ${titleOf(run)}. ${reason}`);
  if (run && to === 'failed') notify(run.show_id, `**Failed:** ${titleOf(run)}. ${error}`);
  return run;
}

export const titleOf = (run) => run.content?.title || 'today\'s video';
