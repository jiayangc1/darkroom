// Songs: download once, analyse once, keep both on disk.
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import config from './config.js';
import { run } from './exec.js';

const SCRIPTS = path.join(import.meta.dirname, '../chess/scripts');
const files = (id) => ({ wav: path.join(config.songsDir, `${id}.wav`), info: path.join(config.songsDir, `${id}.json`) });

const NOISE = /\s*[([][^)\]]*\b(official|audio|video|lyrics?|visuali[sz]er|hd|4k)\b[^)\]]*[)\]]/gi;
function nameOf(meta) {
  let title = (meta.track || meta.title || '').replace(NOISE, '').trim();
  let artist = meta.artist || '';
  if (!artist && title.includes(' - ')) [artist, title] = [title.split(' - ')[0], title.split(' - ').slice(1).join(' - ')];
  if (title.length > 32) title = title.replace(/\s*[([][^)\]]*[)\]]/g, '') || title; // long artist credits don't fit on screen
  return { title: title.trim(), artist: (artist || meta.uploader || '').replace(/ - Topic$/, '').trim() };
}

/** Download and analyse a song unless that is already done. Returns { usable, reason, title, artist, bpm, drops, duration, wav, analysis }. */
export async function prepareSong(song, signal) {
  const f = files(song.id);
  if (existsSync(f.wav) && existsSync(f.info)) return { ...JSON.parse(await readFile(f.info, 'utf8')), wav: f.wav };
  await mkdir(config.songsDir, { recursive: true });
  const isLink = /^https:\/\//i.test(song.query);
  const { stdout } = await run(config.ytDlp, [
    '--no-playlist', '--no-progress', '--js-runtimes', `node:${process.execPath}`, '-x', '--audio-format', 'wav',
    '--match-filters', 'duration>=45 & duration<=420 & !is_live',
    '--print', 'after_move:%(.{title,track,artist,uploader,duration})j', '-o', path.join(config.songsDir, `${song.id}.%(ext)s`),
    '--', isLink ? song.query : `ytsearch1:${song.query} audio`,
  ], { signal, timeoutMs: 5 * 60_000 });
  const meta = stdout.trim().split('\n').filter((l) => l.startsWith('{')).pop();
  if (!meta || !existsSync(f.wav)) return { usable: false, reason: 'Nothing between 45 seconds and 7 minutes was found' };
  const m = JSON.parse(meta);
  const tmp = `${f.info}.analysis`;
  await run(config.python, [path.join(SCRIPTS, 'analyze_song.py'), f.wav, '-o', tmp], { signal, timeoutMs: 3 * 60_000 });
  const analysis = JSON.parse(await readFile(tmp, 'utf8'));
  await rm(tmp, { force: true });
  const info = {
    usable: analysis.usable, reason: analysis.usable ? null : 'No two clear drops with a quiet moment before them, so the cuts would not land',
    ...nameOf(m), bpm: Math.round(analysis.bpm), drops: analysis.drops.length, duration: Math.round(m.duration), analysis,
  };
  if (info.usable) await writeFile(f.info, JSON.stringify(info));
  else await rm(f.wav, { force: true });
  return { ...info, wav: f.wav };
}
