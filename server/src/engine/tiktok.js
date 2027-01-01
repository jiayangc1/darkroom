// TikTok: delivers each video to the TikTok app as a draft. Posting publicly by API needs an audit that TikTok does not
// give to tools for your own account, so the owner finishes the post on their phone.
import { pool } from '../db.js';
import config from '../config.js';
import bunny from '../bunny.js';
import { decrypt, encrypt } from './secrets.js';
import { movePost } from './posts.js';
import { PlatformError } from './platform-error.js';
import { notify } from './notify.js';

const API = 'https://open.tiktokapis.com/v2';
const SCOPES = 'user.info.basic,video.upload';
const WHOLE_MAX = 64_000_000;
const CHUNK = 32_000_000;
const redirectUri = () => `${config.publicBaseUrl}/oauth/tiktok/callback`;

export const configured = () => Boolean(config.engine.tiktokClientKey && config.engine.tiktokClientSecret && config.engine.secret.length >= 32);
export const authUrl = (state) => `https://www.tiktok.com/v2/auth/authorize/?${new URLSearchParams({
  client_key: config.engine.tiktokClientKey, redirect_uri: redirectUri(), response_type: 'code', scope: SCOPES, state,
})}`;

async function request(url, init) {
  try {
    return await fetch(url, { signal: AbortSignal.timeout(60_000), ...init });
  } catch (err) {
    throw new PlatformError(`Could not reach TikTok: ${err.message}`);
  }
}

async function call(tok, method, path, body) {
  const res = await request(`${API}${path}`, {
    method, headers: { Authorization: `Bearer ${tok}`, ...(body ? { 'Content-Type': 'application/json; charset=UTF-8' } : {}) }, body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  const code = data.error?.code;
  if (!res.ok || (code && code !== 'ok')) {
    const message = code === 'spam_risk_too_many_pending_share'
      ? 'TikTok holds at most 5 unposted drafts a day. Post or delete some in the TikTok app.' : data.error?.message || `TikTok answered ${res.status}`;
    throw new PlatformError(message, { status: res.status, reason: code, reconnect: ['access_token_invalid', 'scope_not_authorized'].includes(code) });
  }
  return data.data;
}

async function tokens(params) {
  const res = await request(`${API}/oauth/token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, // set by hand: TikTok rejects the charset fetch would add
    body: new URLSearchParams({ client_key: config.engine.tiktokClientKey, client_secret: config.engine.tiktokClientSecret, ...params }).toString(),
  });
  const t = await res.json().catch(() => ({}));
  if (!res.ok || t.error) throw new PlatformError(t.error_description || `TikTok sign-in failed (${res.status})`, { status: res.status, reconnect: t.error === 'invalid_grant' });
  cached = { refresh: t.refresh_token, token: t.access_token, until: Date.now() + (t.expires_in - 120) * 1000 };
  return t;
}

let cached = null;
const expiry = (t) => new Date(Date.now() + Number(t.refresh_expires_in) * 1000);

export async function connect(code) {
  const t = await tokens({ grant_type: 'authorization_code', code, redirect_uri: redirectUri() });
  if (!String(t.scope).includes('video.upload')) throw new PlatformError('TikTok was connected without permission to upload. Connect again and allow it.');
  const me = await call(t.access_token, 'GET', '/user/info/?fields=open_id,display_name');
  return { externalId: t.open_id, title: me.user?.display_name || 'TikTok', token: t.refresh_token, expiresAt: expiry(t) };
}

export async function token(channel) {
  const refresh = decrypt(channel.token);
  if (cached && cached.refresh === refresh && cached.until > Date.now()) return cached.token;
  const t = await tokens({ grant_type: 'refresh_token', refresh_token: refresh });
  // Each refresh replaces the saved one; the old one stops working at once.
  await pool.query('UPDATE channels SET token = $2, token_expires_at = $3 WHERE id = $1', [channel.id, encrypt(t.refresh_token), expiry(t)]);
  return t.access_token;
}
export const revoke = async () => {
  cached = null;
};

export const startAt = (publishAt) => publishAt;

async function deliver(tok, p) {
  if (!p.output_path) throw new PlatformError('The rendered file is no longer stored', { status: 400 });
  const size = Number(p.output_bytes);
  let s = p.upload_session ? JSON.parse(decrypt(p.upload_session)) : null;
  if (s) {
    const st = await call(tok, 'POST', '/post/publish/status/fetch/', { publish_id: s.id });
    if (st.status !== 'PROCESSING_UPLOAD') return void (await movePost(p, ['uploading'], 'uploaded', 'next_at = now()')); // all bytes arrived
    if (Number(st.uploaded_bytes) > 0 || Date.now() > s.until) s = null; // an unfinished upload never reaches the app
  }
  if (!s) {
    const chunk = size <= WHOLE_MAX ? size : CHUNK;
    const made = await call(tok, 'POST', '/post/publish/inbox/video/init/', {
      source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: chunk, total_chunk_count: Math.floor(size / chunk) },
    });
    s = { id: made.publish_id, url: made.upload_url, chunk, until: Date.now() + 50 * 60_000 };
    if (!(await movePost(p, ['pending', 'uploading'], 'uploading', 'upload_session = $4', [encrypt(JSON.stringify(s))]))) return undefined;
  }
  await send(s, p.output_path, size);
  await movePost(p, ['uploading'], 'uploaded', `next_at = now() + interval '20 seconds'`);
  return undefined;
}

/** Chunks in order; the last one takes the remainder, as TikTok requires. */
async function send(s, storagePath, size) {
  const count = Math.floor(size / s.chunk);
  const put = async (body, first, length) => {
    const res = await request(s.url, {
      method: 'PUT', headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(length), 'Content-Range': `bytes ${first}-${first + length - 1}/${size}` },
      body, duplex: 'half', signal: AbortSignal.timeout(15 * 60_000),
    });
    if (!res.ok) throw new PlatformError(`TikTok refused the upload (${res.status})`, { status: res.status, retryable: true });
  };
  const { stream } = await bunny.getStream(storagePath);
  if (count === 1) return put(stream, 0, size);
  let parts = [];
  let held = 0;
  let sent = 0;
  let n = 0;
  for await (const d of stream) {
    parts.push(d);
    held += d.length;
    while (n < count - 1 && held >= s.chunk) {
      const all = Buffer.concat(parts);
      await put(all.subarray(0, s.chunk), sent, s.chunk);
      parts = [all.subarray(s.chunk)];
      held -= s.chunk;
      sent += s.chunk;
      n++;
    }
  }
  return put(Buffer.concat(parts), sent, held);
}

async function poll(tok, p) {
  const st = await call(tok, 'POST', '/post/publish/status/fetch/', { publish_id: JSON.parse(decrypt(p.upload_session)).id });
  if (st.status === 'PUBLISH_COMPLETE') {
    await movePost(p, ['uploaded', 'inbox'], 'published', 'published_at = now()');
  } else if (st.status === 'SEND_TO_USER_INBOX') {
    if (p.state === 'uploaded' && (await movePost(p, ['uploaded'], 'inbox', `next_at = now() + interval '30 minutes'`))) {
      // Drafts can't carry a caption, so the alert brings it along, ready to copy.
      notify(p.show_id, `**Ready in your TikTok app.** Open the notification from Darkroom there and post it. Caption:\n${p.content.title}\n${(p.content.description.match(/#[\p{L}\p{N}_]+/gu) || []).join(' ')}`);
    } else {
      // Keep looking for three days, then leave it as a draft.
      await pool.query(`UPDATE posts SET next_at = CASE WHEN publish_at < now() - interval '3 days' THEN 'infinity' ELSE now() + interval '30 minutes' END WHERE id = $1`, [p.id]);
    }
  } else if (st.status === 'FAILED') {
    throw new PlatformError(`TikTok could not use the video (${st.fail_reason})`, { status: 400 });
  } else await pool.query(`UPDATE posts SET next_at = now() + interval '20 seconds' WHERE id = $1`, [p.id]);
}

/** A delivered draft can only be deleted in the TikTok app. */
const remove = (_tok, p) => movePost(p, ['removing'], 'removed');

export const steps = { pending: deliver, uploading: deliver, uploaded: poll, inbox: poll, removing: remove };
