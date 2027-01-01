// The engine's clock: starts daily runs, follows renders, keeps the song list stocked and drives posting.
import { tx } from '../db.js';
import { loop } from '../sweeper.js';
import { addTask, advance, createRun, titleOf } from './runs.js';
import { expireTasks } from './tasks.js';
import { startPosts, workPosts } from './posting.js';
import { notify } from './notify.js';

const LOW_SONGS = 10;
const LOW_BACKGROUND = 4;

/** Start today's run once the start time has passed. Switching a show on late in the day waits for tomorrow. */
async function startDueRuns(c) {
  const { rows } = await c.query(
    `SELECT s.*, to_char(l.t, 'YYYY-MM-DD') AS today
       FROM shows s, LATERAL (SELECT now() AT TIME ZONE s.timezone AS t) l
      WHERE s.enabled AND extract(dow FROM l.t)::int = ANY(s.days) AND l.t::time >= s.start_time::time
        AND (l.t::date + s.start_time::time) AT TIME ZONE s.timezone >= s.enabled_at
        AND NOT EXISTS (SELECT 1 FROM runs r WHERE r.show_id = s.id AND r.kind = 'daily' AND r.local_date = l.t::date)`,
  );
  for (const show of rows) {
    const run = await tx((t) => createRun(t, show, { kind: 'daily', localDate: show.today }));
    if (run) console.log(`[engine] started ${show.today} (${run.id})`);
  }
}

async function followRenders(c) {
  const { rows } = await c.query(
    `SELECT r.id, r.take, j.status, j.error FROM runs r JOIN jobs j ON j.id = r.job_id
      WHERE r.state = 'rendering' AND j.status IN ('done', 'failed', 'canceled', 'expired')`,
  );
  for (const r of rows) {
    await tx(async (t) => {
      if (r.status !== 'done') {
        await advance(t, r.id, r.take, ['rendering'], 'failed', { error: `Rendering failed: ${r.error?.message || r.status}` });
      } else if (await advance(t, r.id, r.take, ['rendering'], 'checking')) await addTask(t, { kind: 'check', runId: r.id, take: r.take });
    });
  }
}

/** Keep both kinds of music stocked for shows that are on. Edits use a song once, so they need more. */
async function stockSongs(c) {
  const { rows } = await c.query(
    `SELECT k.kind FROM (VALUES ('phonk', 'chess', $1::int), ('background', 'opening', $2::int)) AS k(kind, type, low)
       JOIN shows s ON s.type = k.type AND s.enabled AND (s.settings->>'topUp')::boolean
      WHERE (SELECT count(*) FROM songs WHERE status <> 'rejected' AND kind = k.kind AND (k.kind = 'background' OR last_used_at IS NULL)) < k.low
        AND NOT EXISTS (SELECT 1 FROM maker_tasks WHERE kind = 'topup' AND song_kind = k.kind AND (status IN ('queued', 'running') OR created_at > now() - interval '6 hours'))`,
    [LOW_SONGS, LOW_BACKGROUND],
  );
  for (const r of rows) await addTask(c, { kind: 'topup', songKind: r.kind });
}

/** A run that has sat unfinished for two hours means a machine is off. Say so once. */
async function alertStuck(c) {
  const { rows } = await c.query(
    `UPDATE runs SET alerted_at = now() WHERE state IN ('making', 'rendering', 'checking') AND alerted_at IS NULL AND updated_at < now() - interval '2 hours' RETURNING *`,
  );
  for (const r of rows) {
    notify(r.show_id, `**Stuck:** ${titleOf(r)} has been ${r.state} for two hours. Check that the ${r.state === 'rendering' ? 'Mac Studio' : 'maker on Proxmox'} is on.`);
  }
}

export function startEngine() {
  const stops = [
    loop('engine', 4244, [startDueRuns, expireTasks, followRenders, stockSongs, alertStuck, startPosts], 10_000),
    loop('posting', 4245, [workPosts], 15_000), // separate: an upload can take minutes
  ];
  return () => stops.forEach((s) => s());
}
