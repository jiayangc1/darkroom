// Instagram Reels (Instagram API with Unified login). It has no scheduling of its own, so the video is prepared a few
// minutes early and published by us at the slot.
import { pool } from '../db.js';
import config from '../config.js';
import { decrypt, encrypt } from './secrets.js';
import { captionFor, movePost } from './posts.js';
import { PlatformError } from './platform-error.js';

const GRAPH = 'https://graph.facebook.com/v27.0';
const PREPARE_MS = 10 * 60_000;
const INVALID_TOKEN = 190;
const redirectUri = () => `${config.publicBaseUrl}/oauth/instagram/callback`;

export const configured = () =>
  Boolean(config.engine.metaAppId && config.engine.metaAppSecret && config.engine.metaConfigId && config.engine.secret.length >= 32);
/** What the app may do is set by the login configuration in Meta's dashboard, not by a scope here. */
export const authUrl = (state) => `https://www.facebook.com/dialog/oauth?${new URLSearchParams({
  client_id: config.engine.metaAppId, config_id: config.engine.metaConfigId, redirect_uri: redirectUri(), response_type: 'code',
  override_default_response_type: 'true', prompt: 'login', state,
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
      status: res.status, reason: String(e.error_subcode || e.code || ''), reconnect: e.code === INVALID_TOKEN,
      ...(e.is_transient ? { retryable: true } : {}),
    });
  }
  return data;
}
const get = (path, tok, params = {}) => call(`${GRAPH}/${path}?${new URLSearchParams({ ...params, access_token: tok })}`);
const post = (path, tok, params) => call(`${GRAPH}/${path}`, { method: 'POST', body: new URLSearchParams({ ...params, access_token: tok }) });

export async function connect(code) {
  const { metaAppId: id, metaAppSecret: secret } = config.engine;
  const exchange = (extra = {}) => call(`${GRAPH}/oauth/access_token?${new URLSearchParams({ client_id: id, client_secret: secret, code, ...extra })}`);
  // Meta's guide leaves redirect_uri out here; its older login flow insists on it.
  const t = await exchange().catch(() => exchange({ redirect_uri: redirectUri() }));
  const { data = [] } = await get('me/assigned_instagram_accounts', t.access_token, { fields: 'id,username' });
  if (!data.length) throw new PlatformError('No Instagram account was shared. Connect again and choose your account; it has to be a Creator or Business account.');
  return {
    externalId: String(data[0].id), title: `@${data[0].username}`, token: t.access_token,
    expiresAt: t.expires_in ? new Date(Date.now() + Number(t.expires_in) * 1000) : null,
  };
}

/** The login belongs to the business and is set not to expire; if it is withdrawn, calls say so and the owner reconnects. */
export const token = async (channel) => decrypt(channel.token);
export const revoke = async () => {}; // Instagram has no call for this; the saved login is simply deleted

export const startAt = (publishAt) => new Date(publishAt.getTime() - PREPARE_MS);

async function prepare(tok, p) {
  if (!p.output_url) throw new PlatformError('The rendered file is no longer stored', { status: 400 });
  const made = await post(`${p.channel_ext_id}/media`, tok, {
    media_type: 'REELS', video_url: p.output_url, caption: captionFor('instagram', p.content), share_to_feed: 'true',
    ...(p.content.coverUrl ? { cover_url: p.content.coverUrl } : { thumb_offset: '800' }),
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
    id = list.data?.find((m) => (m.caption || '').split('\n')[0].trim() === captionFor('instagram', p.content).split('\n')[0].trim())?.id || null;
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
