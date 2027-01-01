// Asks Darkroom for work, one task at a time.
import { readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import config from './config.js';
import * as api from './api.js';
import { prepareSong } from './songs.js';
import { suggestSongs } from './claude.js';
import * as chess from './shows/chess.js';
import * as opening from './shows/opening.js';
import { check } from './shows/check.js';
import { Stop } from './shows/common.js';

const HEARTBEAT_MS = 20_000;
const KEEP_WORK_DAYS = 4;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString(), ...a);

const SHOWS = { chess, opening };

const HANDLERS = {
  make: (task, ctx) => SHOWS[task.type].make(task, ctx),
  check,
  song: async (task, { signal }) => {
    const { usable, reason, title, artist, bpm, drops, duration } = await prepareSong(task.song, signal);
    return { usable, reason, title, artist, bpm, drops, duration };
  },
  topup: async (task, { signal }) => ({ songs: await suggestSongs(task.songKind, task.known, task.want, signal) }),
};

async function work(task) {
  const tag = `[${task.kind} ${task.id.slice(0, 8)}]`;
  const abort = new AbortController();
  const beat = setInterval(() => {
    api.progress(task.id).catch((err) => {
      if (api.isLost(err)) abort.abort(err);
    });
  }, HEARTBEAT_MS);
  const step = (name, state, detail) => api.progress(task.id, { step: name, state, detail });
  log(tag, 'start', `attempt ${task.attempt}`);
  try {
    const result = await HANDLERS[task.kind](task, { signal: abort.signal, step });
    await api.complete(task.id, result);
    log(tag, 'done');
  } catch (err) {
    if (abort.signal.aborted || api.isLost(err)) return log(tag, 'dropped: it was skipped, remade or handed on');
    log(tag, 'failed:', err.message);
    await api.fail(task.id, err.message, !(err instanceof Stop)).catch((e) => log(tag, 'could not report:', e.message));
  } finally {
    clearInterval(beat);
  }
  return undefined;
}

async function cleanWork() {
  for (const name of await readdir(config.workDir).catch(() => [])) {
    const dir = path.join(config.workDir, name);
    if (Date.now() - (await stat(dir)).mtimeMs > KEEP_WORK_DAYS * 86_400_000) await rm(dir, { recursive: true, force: true });
  }
}

export async function start() {
  if (!config.token) throw new Error('MAKER_TOKEN is not set');
  log(`[maker] started (server ${config.serverUrl})`);
  let wait = 0;
  for (;;) {
    try {
      const task = await api.claim();
      wait = 0;
      if (task) {
        await cleanWork();
        await work(task);
      }
    } catch (err) {
      wait = Math.min(60_000, (wait || 2500) * 2);
      log(`[maker] ${err.message}; trying again in ${wait / 1000} s`);
      await sleep(wait);
    }
  }
}
