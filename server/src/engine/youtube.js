// YouTube: upload early as private, let YouTube publish it at the slot, then confirm it is really public.
import { pool } from '../db.js';
import * as yt from './youtube-api.js';
import { decrypt, encrypt } from './secrets.js';
import { movePost, giveUp } from './posts.js';
import { PlatformError } from './platform-error.js';
import { notify } from './notify.js';
import { titleOf } from './runs.js';

export { authUrl, configured, connect, revoke, setWords } from './youtube-api.js';
export const token = (channel) => yt.accessToken(channel);
/** Uploading can start as soon as the video is ready. */
export const startAt = () => new Date();

async function upload(tok, post) {
  const size = Number(post.output_bytes);
  let session = post.upload_session ? decrypt(post.upload_session) : null;
  let id = null;
  if (session) {
    const s = await yt.uploadStatus(session, size);
    if (s.id) id = s.id;
    else if (s.partial) session = null; // never became a video; start over rather than splice
    else if (s.gone) {
      id = await yt.findUploaded(tok, post);
      session = null;
    }
  }
  if (!id) {
    if (!post.output_path) throw new PlatformError('The rendered file is no longer stored', { status: 400 });
    if (!session) {
      session = await yt.openUpload(tok, post, post.content, size);
      // Saved before any bytes are sent: after a crash we ask this address what happened instead of uploading again.
      if (!(await movePost(post, ['pending', 'uploading'], 'uploading', 'upload_session = $4, upload_bytes = $5', [encrypt(session), size]))) return;
    }
    id = await yt.sendFile(session, post.output_path, size);
  }
  // A skip during the upload turned this post into 'removing'; it still needs the id to delete the video.
  await pool.query('UPDATE posts SET external_id = $2, url = $3 WHERE id = $1', [post.id, id, `https://youtu.be/${id}`]);
  const next = await movePost(post, ['pending', 'uploading'], 'uploaded');
  if (next) await release(tok, { ...post, ...next });
}

async function release(tok, post) {
  if (post.content.thumbPath) {
    await yt.setThumbnail(tok, post.external_id, post.content.thumbPath).catch((err) => console.error(`[engine] thumbnail not set: ${err.message}`));
  }
  if (post.rehearsal) return void (await movePost(post, ['uploaded'], 'private'));
  const at = new Date(post.publish_at);
  if (at.getTime() > Date.now() + 60_000) {
    await yt.setRelease(tok, post.external_id, at.toISOString());
    await movePost(post, ['uploaded'], 'scheduled', `next_at = publish_at + interval '2 minutes'`);
  } else {
    await yt.setRelease(tok, post.external_id, null);
    await movePost(post, ['uploaded'], 'scheduled', `publish_at = now(), next_at = now() + interval '2 minutes'`);
  }
}

async function confirm(tok, post) {
  const s = await yt.videoState(tok, post.external_id);
  if (s.missing) return giveUp(post, 'The video is no longer on YouTube');
  if (s.rejection || ['failed', 'rejected', 'deleted'].includes(s.upload)) return giveUp(post, `YouTube rejected it (${s.rejection || s.upload})`);
  if (s.privacy !== 'public') throw new PlatformError('YouTube has not made it public yet', { status: 503 });
  const done = await movePost(post, ['scheduled'], 'published', 'published_at = coalesce(publish_at, now()), blocked = $4', [s.blocked]);
  if (done && s.blocked) notify(post.show_id, `**Posted, but limited:** ${titleOf(post)}. ${s.blocked}.`);
  return undefined;
}

async function remove(tok, post) {
  let id = post.external_id;
  if (!id && post.upload_session) {
    const s = await yt.uploadStatus(decrypt(post.upload_session), Number(post.upload_bytes));
    id = s.id || (s.gone ? await yt.findUploaded(tok, post) : null);
  }
  if (id) await yt.deleteVideo(tok, id);
  await movePost(post, ['removing'], 'removed');
}

export const steps = { pending: upload, uploading: upload, uploaded: release, scheduled: confirm, removing: remove };
