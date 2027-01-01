// TikTok through Zernio, a posting service whose app TikTok has approved to post publicly. Used when ZERNIO_API_KEY is
// set; without it, tiktok.js delivers drafts. Zernio holds the TikTok login, so no token is kept here.
import { randomUUID } from 'node:crypto';
import { pool } from '../db.js';
import config from '../config.js';
import { decrypt, encrypt } from './secrets.js';
import { movePost } from './posts.js';
import { PlatformError } from './platform-error.js';
import { titleOf } from './runs.js';
import { notify } from './notify.js';

const API = 'https://api.zernio.com/v2';
const PREFIX = 'zernio:';
const KEY_HOURS = 23; // Zernio forgets an idempotency key after 24 hours
const LINK_HOURS = 6;

export const configured = () => Boolean(config.engine.zernioKey && config.engine.secret.length >= 32);
/** Channels connected this way are told apart by their id, so ones connected for drafts keep working. */
export const owns = (channel) => channel.external_id.startsWith(PREFIX);

async function call(method, path, body, headers = {}) {
  let res;
  try {
    res = await fetch(`${API}${path}`, {
      method, signal: AbortSignal.timeout(90_000), body: body ? JSON.stringify(body) : undefined,
      headers: { Authorization: `Bearer ${config.engine.zernioKey}`, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    });
  } catch (err) {
    throw new PlatformError(`Could not reach Zernio: ${err.message}`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = data.error || {};
    throw new PlatformError(`Zernio: ${e.message || `answered ${res.status}`}`, {
      status: res.status, reason: e.code, reconnect: ['reconnect_required', 'account_reconnect_required'].includes(e.code),
      ...(typeof e.retryable === 'boolean' ? { retryable: e.retryable } : {}),
    });
  }
  return data;
}

export async function authUrl(state) {
  const made = await call('POST', '/connections', {
    platform: 'tiktok', scopes: ['posting'], redirectUrl: `${config.publicBaseUrl}/oauth/tiktok/callback?${new URLSearchParams({ state })}`,
  });
  if (!made.authUrl) throw new PlatformError('Zernio did not return a TikTok sign-in link');
  return made.authUrl;
}

/** `connectionId` comes back in the address; what it connected is read from Zernio, not from the address. */
export async function connect(connectionId) {
  const c = await call('GET', `/connections/${encodeURIComponent(connectionId)}`);
  if (c.platform !== 'tiktok' || c.status !== 'connected' || !c.accountIds?.length) {
    throw new PlatformError(c.error?.message || 'TikTok was not connected. Try again and allow everything it asks for.');
  }
  const account = await call('GET', `/accounts/${encodeURIComponent(c.accountIds[0])}`);
  const name = account.username?.replace(/^@/, '');
  return { externalId: `${PREFIX}${c.accountIds[0]}`, title: name ? `@${name}` : account.displayName || 'TikTok', token: 'held by Zernio', expiresAt: null };
}

const accountOf = (externalId) => encodeURIComponent(externalId.slice(PREFIX.length));

export const token = async () => null;
export async function revoke(channel) {
  await call('DELETE', `/accounts/${accountOf(channel.external_id)}`).catch((err) => {
    if (err.status !== 404) throw err;
  });
}

export const startAt = (publishAt) => publishAt;

/** TikTok shows one caption and no title; it allows 2,200 characters. */
const caption = (c) => `${c.title}\n\n${c.description || ''}`.trim().slice(0, 2200);

const session = (p) => (p.upload_session ? JSON.parse(decrypt(p.upload_session)) : null);

/** The key is saved before the call and reused until it is answered, so a lost reply never posts the video twice. */
async function send(_tok, p) {
  if (!p.output_url) throw new PlatformError('The rendered file is no longer stored', { status: 400 });
  let s = session(p);
  if (!s) {
    s = { key: randomUUID(), at: Date.now() };
    if (!(await movePost(p, ['pending'], 'uploading', 'upload_session = $4', [encrypt(JSON.stringify(s))]))) return;
  } else if (Date.now() - s.at > KEY_HOURS * 3_600_000) {
    throw new PlatformError('It is not known whether this reached TikTok. Check there before posting it again.', { status: 400 });
  }
  const made = await call('POST', '/posts', {
    content: caption(p.content),
    mediaItems: [{ type: 'video', url: p.output_url }],
    platforms: [{
      platform: 'tiktok', accountId: p.channel_ext_id.slice(PREFIX.length),
      platformOptions: {
        privacyLevel: 'PUBLIC_TO_EVERYONE', allowComment: true, allowDuet: true, allowStitch: true, videoCoverTimestampMs: 800,
        contentPreviewConfirmed: true, expressConsentGiven: true, // the owner set this show to post by itself
      },
    }],
    publishNow: true,
  }, { 'Idempotency-Key': s.key }).catch((err) => {
    if (err.reason === 'idempotency_conflict') err.retryable = true; // the first try is still running
    throw err;
  });
  const sent = [encrypt(JSON.stringify({ ...s, id: made.id }))];
  if (await movePost(p, ['uploading'], 'uploaded', `upload_session = $4, next_at = now() + interval '30 seconds'`, sent)) return;
  await pool.query('UPDATE posts SET upload_session = $2 WHERE id = $1', [p.id, sent[0]]); // skipped meanwhile: removing needs the id
}

async function poll(_tok, p) {
  const made = await call('GET', `/posts/${encodeURIComponent(session(p).id)}`);
  const t = made.platforms?.find((x) => x.platform === 'tiktok') || {};
  if (t.status === 'published') {
    // TikTok gives out the address some minutes after the video is live.
    const waiting = !t.platformPostUrl && Date.now() - session(p).at < LINK_HOURS * 3_600_000;
    await movePost(p, ['uploaded', 'published'], 'published',
      `external_id = $4, url = $5, published_at = coalesce(published_at, now()), next_at = CASE WHEN $6 THEN now() + interval '5 minutes' ELSE 'infinity' END`,
      [t.platformPostId || null, t.platformPostUrl || null, waiting]);
    if (!waiting && t.publicPostUnconfirmed) notify(p.show_id, `**Check TikTok:** it accepted ${titleOf(p)}, but never confirmed that it is public.`);
  } else if (p.state === 'published') {
    await pool.query(`UPDATE posts SET next_at = 'infinity' WHERE id = $1`, [p.id]);
  } else if (['failed', 'cancelled'].includes(t.status)) {
    throw new PlatformError(`TikTok did not take the video: ${t.error?.message || t.platformError?.message || t.status}`, { status: 400 });
  } else await pool.query(`UPDATE posts SET next_at = now() + interval '30 seconds' WHERE id = $1`, [p.id]);
}

/** Stops a post that is still on its way. Once it is live, only the TikTok app can delete it. */
async function remove(_tok, p) {
  const s = session(p);
  let stopped = !s;
  if (s?.id) {
    stopped = await call('DELETE', `/posts/${encodeURIComponent(s.id)}`).then(() => true, (err) => {
      if (err.status === 404) return true;
      if (err.reason === 'invalid_resource_state') return false;
      throw err;
    });
  }
  if ((await movePost(p, ['removing'], 'removed')) && !stopped) {
    notify(p.show_id, `**A skipped video may be public on TikTok:** ${titleOf(p)}. If it is there, delete it in the TikTok app.`);
  }
}

export const steps = { pending: send, uploading: send, uploaded: poll, published: poll, removing: remove };
