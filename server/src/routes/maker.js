// API for the maker on Proxmox. It only ever calls out to us.
import express, { Router } from 'express';
import { HttpError, makerAuth } from '../auth.js';
import { pool } from '../db.js';
import config from '../config.js';
import { UUID_RE } from '../jobs/service.js';
import { claimTask, completeTask, failTask, ownedTask, progress, receiveBundle } from '../engine/tasks.js';

const router = Router();
router.use(makerAuth);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const h = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    next(err);
  }
};
const task = (req) => {
  if (!UUID_RE.test(req.params.id)) throw new HttpError(409, 'not_owner', 'Unknown task');
  return ownedTask(req.maker.id, req.params.id);
};

router.put('/tasks/:id/bundle', h(async (req, res) => {
  await receiveBundle(req, await task(req));
  res.json({ ok: true });
}));

router.use(express.json({ limit: '2mb' })); // a check result carries the poster image

router.post('/claim', h(async (req, res) => {
  let gone = false;
  res.on('close', () => {
    if (!res.writableFinished) gone = true;
  });
  const deadline = Date.now() + config.claimWaitSec * 1000;
  while (!gone) {
    const t = await claimTask(req.maker.id);
    // If the maker vanished meanwhile, the lease runs out and the task is queued again.
    if (t) return res.json(t);
    if (Date.now() >= deadline) break;
    await sleep(2000);
  }
  if (!gone) res.status(204).end();
  return undefined;
}));

router.post('/tasks/:id/progress', h(async (req, res) => {
  const t = await task(req);
  const { step, state, detail } = req.body || {};
  const ok = typeof step === 'string' && /^[a-z]{1,20}$/.test(step) && ['running', 'done'].includes(state);
  await progress(t, ok ? { step, state, detail: typeof detail === 'string' ? detail.slice(0, 200) : null } : {});
  res.json({ ok: true });
}));

router.post('/tasks/:id/complete', h(async (req, res) => {
  await completeTask(await task(req), req.body?.result);
  res.json({ ok: true });
}));

router.post('/tasks/:id/fail', h(async (req, res) => {
  await failTask(pool, await task(req), req.body?.message, req.body?.retryable === true);
  res.json({ ok: true });
}));

export default router;
