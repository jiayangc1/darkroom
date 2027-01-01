// Songs come from the 55GMS music API: found and downloaded once, analysed once, both kept on disk.
// Background music can also be the owner's own file: "file:Artist - Title [Source].mp3" in the maker's music folder.
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import config from './config.js';
import { run } from './exec.js';

const SCRIPTS = path.join(import.meta.dirname, '../chess/scripts');
const MIN_SECONDS = 45;
const MAX_SECONDS = 420;
const files = (id) => ({ wav: path.join(config.songsDir, `${id}.wav`), info: path.join(config.songsDir, `${id}.json`) });

/** The song itself can't be used; asking again would give the same answer. */
class Unusable extends Error {}

async function music(route, signal) {
  if (!config.musicKey) throw new Error('GMS_MUSIC_KEY is not set');
  const res = await fetch(`${config.musicUrl}/api/v1/music/${route}`, {
    headers: { Authorization: `Bearer ${config.musicKey}` }, signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  if ([400, 404, 422].includes(res.status)) throw new Unusable('55GMS music does not have this song');
  if (res.status === 403) throw new Unusable('55GMS music cannot play this song');
  throw new Error(`55GMS music answered ${res.status}: ${data.message || data.error || 'request failed'}`);
}

const plain = (s) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const LINK = /(?:[?&]v=|youtu\.be\/|\/shorts\/)([\w-]{11})/;

/** The track meant by a link or "Artist - Title". The artist must match: a best match can be someone else's cover. */
async function findTrack(query, signal) {
  const id = LINK.exec(query)?.[1];
  if (id) return music(`tracks/${id}`, signal);
  const { tracks = [] } = await music(`search?q=${encodeURIComponent(query)}`, signal);
  const dash = query.indexOf(' - ');
  const words = dash > 0 ? plain(query.slice(0, dash)).split(' ').filter((w) => w.length > 2 && w !== 'feat') : [];
  const fits = (t) => t.duration >= MIN_SECONDS && t.duration <= MAX_SECONDS;
  const found = tracks.find((t) => fits(t) && (!words.length || words.some((w) => plain(t.artist).includes(w))));
  if (found) return found;
  throw new Unusable(tracks.length ? `55GMS music has no match by that artist (closest: ${tracks[0].artist} - ${tracks[0].title})` : '55GMS music does not have this song');
}

/** Titles go on screen, so drop "(feat. …)" and similar when they are long. */
const shortTitle = (t) => (t.length > 24 ? t.replace(/\s*[([][^)\]]*[)\]]/g, '') || t : t);

/** One of the owner's own tracks. Its name carries the artist, the title and where it is licensed from. */
function ownTrack(query) {
  const name = path.basename(query.slice('file:'.length));
  const wav = path.join(config.musicDir, name); // ffmpeg reads any format, whatever the variable is called
  const m = /^(.+?) - (.+?)(?: \[(.+)\])?\.\w+$/.exec(name);
  if (!m || !existsSync(wav)) return { usable: false, reason: 'This file is not in the maker\'s music folder' };
  return { usable: true, reason: null, artist: m[1], title: m[2], source: m[3] || null, wav };
}

/** Download and analyse a song unless that is already done. Returns { usable, reason, title, artist, bpm, drops, duration, wav, analysis }. */
export async function prepareSong(song, signal) {
  if (song.query.startsWith('file:')) return ownTrack(song.query);
  const f = files(song.id);
  if (existsSync(f.wav) && existsSync(f.info)) return { ...JSON.parse(await readFile(f.info, 'utf8')), wav: f.wav };
  await mkdir(config.songsDir, { recursive: true });
  let track;
  let link;
  try {
    track = await findTrack(song.query, signal);
    if (!(track.duration >= MIN_SECONDS && track.duration <= MAX_SECONDS)) throw new Unusable('It is not between 45 seconds and 7 minutes long');
    link = await music(`tracks/${track.id}/link`, signal);
  } catch (err) {
    if (err instanceof Unusable) return { usable: false, reason: err.message, title: track?.title, artist: track?.artist };
    throw err;
  }
  const background = song.kind === 'background';
  const names = { title: shortTitle(track.title), artist: track.artist };
  const audio = path.join(config.songsDir, `${song.id}.download`);
  try {
    const res = await fetch(link.url, { signal: AbortSignal.any([signal, AbortSignal.timeout(3 * 60_000)]) }); // the first play can take a while to start
    if (res.status === 403) return { usable: false, reason: '55GMS music cannot play this song', ...names };
    if (!res.ok) throw new Error(`55GMS music could not send the song (${res.status})`);
    await writeFile(audio, Buffer.from(await res.arrayBuffer()));
    await run('ffmpeg', ['-v', 'error', '-y', '-i', audio, '-vn', '-ar', '48000', '-ac', '2', f.wav], { signal, timeoutMs: 2 * 60_000 });
  } finally {
    await rm(audio, { force: true });
  }
  if (background) {
    const info = { usable: true, reason: null, ...names, duration: track.duration };
    await writeFile(f.info, JSON.stringify(info));
    return { ...info, wav: f.wav };
  }
  const tmp = `${f.info}.analysis`;
  await run(config.python, [path.join(SCRIPTS, 'analyze_song.py'), f.wav, '-o', tmp], { signal, timeoutMs: 3 * 60_000 });
  const analysis = JSON.parse(await readFile(tmp, 'utf8'));
  await rm(tmp, { force: true });
  const info = {
    usable: analysis.usable, reason: analysis.usable ? null : 'No two clear drops with a quiet moment before them, so the cuts would not land',
    ...names, bpm: Math.round(analysis.bpm), drops: analysis.drops.length, duration: track.duration, analysis,
  };
  if (info.usable) await writeFile(f.info, JSON.stringify(info));
  else await rm(f.wav, { force: true });
  return { ...info, wav: f.wav };
}
