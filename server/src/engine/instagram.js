// Instagram Reels (Instagram API with Instagram login). It has no scheduling of its own, so the video is prepared a few
// minutes early and published by us at the slot.
import { pool } from '../db.js';
import config from '../config.js';
import { decrypt, encrypt } from './secrets.js';
import { movePost } from './posts.js';
import { PlatformError } from './platform-error.js';

const GRAPH = 'https://graph.instagram.com/v27.0';
const SCOPES = 'instagram_business_basic,instagram_business_content_publish';
const PREPARE_MS = 10 * 60_000;
const REFRESH_WHEN_LEFT_MS = 45 * 86_400_000; // tokens last 60 days; renew after about two weeks
const redirectUri = () => `${config.publicBaseUrl}/oauth/instagram/callback`;

export const configured = () => Boolean(config.engine.instagramAppId && config.engine.instagramAppSecret && config.engine.secret.length >= 32);
export const authUrl = (state) => `https://www.instagram.com/oauth/authorize?${new URLSearchParams({
  client_id: config.engine.instagramAppId, redirect_uri: redirectUri(), response_type: 'code', scope: SCOPES, state,
})}`;

async function call(url, init = {}) {
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(60_000), ...init });
  } catch (err) {
    throw new PlatformError(`Could not reach Instagram: ${err.message}`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const e = data.error || {};
    throw new PlatformError(e.error_user_msg || e.message || data.error_message || `Instagram answered ${res.status}`, {
      status: res.status, reason: String(e.error_subcode || e.code || ''), reconnect: e.code === 190,
      ...(e.is_transient ? { retryable: true } : {}),
    });
  }
  return data;
}
const get = (path, tok, params = {}) => call(`${GRAPH}/${path}?${new URLSearchParams({ ...params, access_token: tok })}`);
const post = (path, tok, params) => call(`${GRAPH}/${path}`, { method: 'POST', body: new URLSearchParams({ ...params, access_token: tok }) });
const expiry = (t) => new Date(Date.now() + Number(t.expires_in || 5_184_000) * 1000);

export async function connect(code) {
  const { instagramAppId: id, instagramAppSecret: secret } = config.engine;
  const short = await call('https://api.instagram.com/oauth/access_token', {
    method: 'POST', body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: 'authorization_code', redirect_uri: redirectUri(), code: code.replace(/#_$/, '') }),
  });
  const first = short.data?.[0] || short;
  const long = await call(`https://graph.instagram.com/access_token?${new URLSearchParams({ grant_type: 'ig_exchange_token', client_secret: secret, access_token: first.access_token })}`);
  const me = await get('me', long.access_token, { fields: 'user_id,username' });
  return { externalId: String(me.user_id), title: `@${me.username}`, token: long.access_token, expiresAt: expiry(long) };
}

export async function token(channel) {
  const tok = decrypt(channel.token);
  const left = new Date(channel.token_expires_at).getTime() - Date.now();
  if (left > REFRESH_WHEN_LEFT_MS) return tok;
  try {
    const t = await call(`https://graph.instagram.com/refresh_access_token?${new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: tok })}`);
    await pool.query('UPDATE channels SET token = $2, token_expires_at = $3 WHERE id = $1', [channel.id, encrypt(t.access_token), expiry(t)]);
    return t.access_token;
  } catch (err) {
    if (left > 0 && !err.reconnect) return tok; // still good; renewing is tried again next time
    throw new PlatformError('The Instagram login expired', { reconnect: true });
  }
}
export const revoke = async () => {}; // Instagram has no call for this; the saved login is simply deleted

export const startAt = (publishAt) => new Date(publishAt.getTime() - PREPARE_MS);

/** Reels captions allow 2,200 characters and 30 hashtags. */
const caption = (c) => `${c.title}\n\n${c.description || ''}`.slice(0, 2200);

async function prepare(tok, p) {
  if (!p.output_url) throw new PlatformError('The rendered file is no longer stored', { status: 400 });
  const made = await post(`${p.channel_ext_id}/media`, tok, {
    media_type: 'REELS', video_url: p.output_url, caption: caption(p.content), share_to_feed: 'true', thumb_offset: '800',
  });
  await movePost(p, ['pending'], 'uploading', `upload_session = $4, next_at = now() + interval '30 seconds'`, [encrypt(String(made.id))]);
}

const statusOf = async (tok, p) => (await get(decrypt(p.upload_session), tok, { fields: 'status_code,status' }));

async function poll(tok, p) {
  const s = await statusOf(tok, p);
  if (s.status_code === 'IN_PROGRESS') {
    await pool.query(`UPDATE posts SET next_at = now() + interval '30 seconds' WHERE id = $1`, [p.id]);
  } else if (s.status_code === 'FINISHED' || s.status_code === 'PUBLISHED') {
    await movePost(p, ['uploading'], 'uploaded', 'next_at = greatest(publish_at, now())');
  } else {
    await pool.query(`UPDATE posts SET state = 'pending', upload_session = NULL WHERE id = $1 AND state = 'uploading'`, [p.id]);
    throw new PlatformError(`Instagram could not process the video (${s.status || s.status_code})`, { retryable: true });
  }
}

async function publish(tok, p) {
  const s = await statusOf(tok, p);
  let id;
  if (s.status_code === 'PUBLISHED') {
    // It went out but we never heard back. Find it rather than post again.
    const list = await get(`${p.channel_ext_id}/media`, tok, { fields: 'id,caption,timestamp', limit: '10' });
    id = list.data?.find((m) => (m.caption || '').startsWith(p.content.title))?.id || null;
  } else if (s.status_code === 'FINISHED') {
    id = (await post(`${p.channel_ext_id}/media_publish`, tok, { creation_id: decrypt(p.upload_session) })).id;
  } else {
    await pool.query(`UPDATE posts SET state = 'pending', upload_session = NULL WHERE id = $1 AND state = 'uploaded'`, [p.id]);
    throw new PlatformError('The prepared Instagram video expired', { retryable: true });
  }
  const link = id ? await get(String(id), tok, { fields: 'permalink' }).catch(() => null) : null;
  await movePost(p, ['uploaded'], 'published', 'external_id = $4, url = $5, published_at = now()', [id ? String(id) : null, link?.permalink || null]);
}

/** Nothing is public before publish(), and an unused preparation expires by itself within a day. */
const remove = (_tok, p) => movePost(p, ['removing'], 'removed');

export const steps = { pending: prepare, uploading: poll, uploaded: publish, removing: remove };
