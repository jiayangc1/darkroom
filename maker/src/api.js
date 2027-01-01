import { openAsBlob } from 'node:fs';
import config from './config.js';

export class ApiError extends Error {
  constructor(status, message) {
    super(`server ${status}: ${message}`);
    this.status = status;
  }
}
/** The task was skipped, remade or handed on; stop working on it. */
export const isLost = (err) => err instanceof ApiError && err.status === 409;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BACKOFF = [2000, 10_000, 30_000];

async function call(method, path, { json, body, retries = BACKOFF.length, timeoutMs = 30_000 } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(config.serverUrl + path, {
        method,
        headers: { Authorization: `Bearer ${config.token}`, ...(json ? { 'Content-Type': 'application/json' } : {}) },
        body: json ? JSON.stringify(json) : body,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 204) return null;
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new ApiError(res.status, data.error?.message || 'request failed');
      return data;
    } catch (err) {
      if (attempt >= retries || (err instanceof ApiError && err.status < 500)) throw err;
      await sleep(BACKOFF[attempt]);
    }
  }
}

export const claim = () => call('POST', '/maker/claim', { json: {}, retries: 0, timeoutMs: 60_000 });
export const progress = (id, step = {}) => call('POST', `/maker/tasks/${id}/progress`, { json: step, retries: 1 });
export const complete = (id, result) => call('POST', `/maker/tasks/${id}/complete`, { json: { result }, timeoutMs: 120_000 });
export const fail = (id, message, retryable) => call('POST', `/maker/tasks/${id}/fail`, { json: { message, retryable } });
export const uploadBundle = async (id, file) => call('PUT', `/maker/tasks/${id}/bundle`, { body: await openAsBlob(file), timeoutMs: 10 * 60_000 });
