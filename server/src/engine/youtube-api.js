// YouTube Data API: login, resumable uploads, and the few video calls the engine needs.
import config from '../config.js';
import bunny from '../bunny.js';
import { decrypt } from './secrets.js';
import { PlatformError } from './platform-error.js';

const SCOPE = 'https://www.googleapis.com/auth/youtube';
const API = 'https://www.googleapis.com/youtube/v3';
const UPLOAD = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status';
const GAMING = '20';
const TIMEOUT = 30_000;

const redirectUri = () => `${config.publicBaseUrl}/oauth/youtube/callback`;
export const configured = () => Boolean(config.engine.googleClientId && config.engine.googleClientSecret && config.engine.secret.length >= 32);

export function authUrl(state) {
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: config.engine.googleClientId, redirect_uri: redirectUri(), response_type: 'code', scope: SCOPE,
    access_type: 'offline', prompt: 'consent', state,
  })}`;
}

async function request(url, init = {}) {
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), ...init });
  } catch (err) {
    throw new PlatformError(`Could not reach YouTube: ${err.message}`);
  }
  return res;
}

async function tokenRequest(params) {
  const res = await request('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: config.engine.googleClientId, client_secret: config.engine.googleClientSecret, ...params }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new PlatformError(data.error_description || data.error || `Google sign-in failed (${res.status})`, {
      status: res.status, reason: data.error, reconnect: data.error === 'invalid_grant',
    });
  }
  return data;
}

async function call(token, method, pathAndQuery, body) {
  const res = await request(API + pathAndQuery, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw apiError(res.status, data);
  return data;
}

const apiError = (status, data) =>
  new PlatformError(data?.error?.message || `YouTube answered ${status}`, {
    status, reason: data?.error?.errors?.[0]?.reason || '', reconnect: status === 401,
  });

/** Finish the sign-in. Returns the channel to save. */
export async function connect(code) {
  const t = await tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: redirectUri() });
  if (!t.refresh_token) throw new PlatformError('Google did not return a lasting login. Remove Darkroom from your Google account permissions and connect again.');
  const me = await call(t.access_token, 'GET', '/channels?part=snippet&mine=true');
  const ch = me.items?.[0];
  if (!ch) throw new PlatformError('That Google account has no YouTube channel');
  cached = null;
  return { externalId: ch.id, title: ch.snippet.title, token: t.refresh_token, expiresAt: null };
}

let cached = null; // { stored, token, until }
export async function accessToken(channel) {
  if (cached && cached.stored === channel.token && cached.until > Date.now()) return cached.token;
  const t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: decrypt(channel.token) });
  cached = { stored: channel.token, token: t.access_token, until: Date.now() + (t.expires_in - 120) * 1000 };
  return t.access_token;
}

export async function revoke(channel) {
  await request('https://oauth2.googleapis.com/revoke', { method: 'POST', body: new URLSearchParams({ token: decrypt(channel.token) }) }).catch(() => {});
  cached = null;
}

/** Hidden marker (visible only to the channel owner) that ties a video to its run and take. */
export const marker = (post) => `dr-${post.run_id}-${post.take}`;
const hashtags = (text) => [...text.matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1]).slice(0, 10);
const snippet = (post, words) => ({
  title: words.title.replace(/[<>]/g, ''), description: (words.description || '').replace(/[<>]/g, ''),
  tags: [...hashtags(words.description || ''), marker(post)], categoryId: GAMING,
});

/** Open a resumable upload. Always private: what happens next is a separate, repeatable step. */
export async function openUpload(token, post, words, size) {
  const res = await request(UPLOAD, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`, 'Content-Type': 'application/json',
      'X-Upload-Content-Length': String(size), 'X-Upload-Content-Type': 'video/mp4',
    },
    body: JSON.stringify({ snippet: snippet(post, words), status: { privacyStatus: 'private', selfDeclaredMadeForKids: false } }),
  });
  if (!res.ok) throw apiError(res.status, await res.json().catch(() => ({})));
  const session = res.headers.get('location');
  if (!session) throw new PlatformError('YouTube did not open an upload', { status: 502 });
  return session;
}

/** Where an upload stands: { id } when complete, { open: true } when it can take bytes, { gone: true } when it expired. */
export async function uploadStatus(session, size) {
  const res = await request(session, { method: 'PUT', headers: { 'Content-Range': `bytes */${size}`, 'Content-Length': '0' } });
  if (res.status === 308) return { open: true, partial: Boolean(res.headers.get('range')) };
  if (res.ok) return { id: (await res.json()).id };
  if (res.status === 404 || res.status === 410) return { gone: true };
  throw apiError(res.status, await res.json().catch(() => ({})));
}

/** Send the whole file to an open upload; returns the video id. */
export async function sendFile(session, storagePath, size) {
  const { stream } = await bunny.getStream(storagePath);
  const res = await request(session, {
    method: 'PUT', headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(size) },
    body: stream, duplex: 'half', signal: AbortSignal.timeout(20 * 60_000),
  });
  if (!res.ok) throw apiError(res.status, await res.json().catch(() => ({})));
  return (await res.json()).id;
}

/** Look for an earlier upload of this post among the channel's latest videos. */
export async function findUploaded(token, post) {
  const ch = await call(token, 'GET', '/channels?part=contentDetails&mine=true');
  const list = ch.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!list) return null;
  let items;
  try {
    items = (await call(token, 'GET', `/playlistItems?part=contentDetails&maxResults=25&playlistId=${list}`)).items || [];
  } catch (err) {
    if (err.status === 404) return null; // a channel with no videos has no uploads list yet
    throw err;
  }
  if (!items.length) return null;
  const vids = await call(token, 'GET', `/videos?part=snippet&id=${items.map((i) => i.contentDetails.videoId).join(',')}`);
  return vids.items?.find((v) => v.snippet.tags?.includes(marker(post)))?.id || null;
}

/** Publish now (publishAt null) or at a time. Safe to repeat. */
export const setRelease = (token, id, publishAt) =>
  call(token, 'PUT', '/videos?part=status', {
    id, status: { privacyStatus: publishAt ? 'private' : 'public', selfDeclaredMadeForKids: false, ...(publishAt ? { publishAt } : {}) },
  });

export const setWords = (token, post, words) => call(token, 'PUT', '/videos?part=snippet', { id: post.external_id, snippet: snippet(post, words) });

/** Custom thumbnail. Needs a phone-verified channel; the caller treats a refusal as cosmetic. */
export async function setThumbnail(token, id, storagePath) {
  const { stream, size } = await bunny.getStream(storagePath);
  const res = await request(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${id}&uploadType=media`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/jpeg', 'Content-Length': String(size) }, body: stream, duplex: 'half',
  });
  if (!res.ok) throw apiError(res.status, await res.json().catch(() => ({})));
}

export async function deleteVideo(token, id) {
  try {
    await call(token, 'DELETE', `/videos?id=${id}`);
  } catch (err) {
    if (err.status !== 404) throw err;
  }
}

/** { missing } or { privacy, upload, rejection, blocked } */
export async function videoState(token, id) {
  const v = (await call(token, 'GET', `/videos?part=status,contentDetails&id=${id}`)).items?.[0];
  if (!v) return { missing: true };
  const region = v.contentDetails?.regionRestriction;
  const blocked = region?.blocked?.length ? `Blocked in ${region.blocked.length} countries` : region?.allowed ? `Only viewable in ${region.allowed.length} countries` : null;
  return { privacy: v.status.privacyStatus, upload: v.status.uploadStatus, rejection: v.status.rejectionReason || v.status.failureReason || null, blocked };
}
