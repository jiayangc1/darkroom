// Looks over a finished video before it goes anywhere. The same checks for every kind of show.
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import config from '../config.js';
import { run } from '../exec.js';
import { lookAt } from '../claude.js';
import { dirOf, readJson } from './common.js';

const FORMATS = {
  chess: { width: 1080, height: 1920, loud: -11, tile: 360, grid: 'tile=4x3', poster: '1.2' },
  opening: { width: 1920, height: 1080, loud: -14, tile: 640, grid: 'tile=3x4', poster: '3' },
};
const SHEET = 12;

/** Look over the finished video. Anything doubtful is reported, never fixed silently. */
export async function check(task, { signal, step }) {
  const dir = dirOf(task.run);
  await mkdir(dir, { recursive: true });
  await step('check', 'running');
  const mp4 = path.join(dir, 'out.mp4');
  const res = await fetch(task.videoUrl, { signal: AbortSignal.any([signal, AbortSignal.timeout(5 * 60_000)]) });
  if (!res.ok) throw new Error(`Could not download the render (${res.status})`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(mp4));

  const problems = [];
  const probe = JSON.parse((await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', mp4], { signal })).stdout);
  const v = probe.streams.find((s) => s.codec_type === 'video');
  const seconds = Number(probe.format.duration);
  const want = FORMATS[task.type];
  if (v?.width !== want.width || v?.height !== want.height) problems.push(`The picture is ${v?.width}x${v?.height}, not ${want.width}x${want.height}`);
  const expected = task.video ? task.video.frames / task.video.fps : null;
  if (expected && Math.abs(seconds - expected) > 0.5) problems.push(`It is ${seconds.toFixed(1)} s long instead of ${expected.toFixed(1)} s`);
  if (!probe.streams.some((s) => s.codec_type === 'audio')) problems.push('It has no sound');
  else {
    const { output } = await run('ffmpeg', ['-hide_banner', '-nostats', '-i', mp4, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { signal });
    const loud = Number(/I:\s+(-?[\d.]+) LUFS/.exec(output.slice(output.lastIndexOf('Summary:')))?.[1]);
    const peak = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(output.slice(output.lastIndexOf('Summary:')))?.[1]);
    if (!(loud > want.loud - 5 && loud < want.loud + 5)) problems.push(`The sound is at ${loud} LUFS; about ${want.loud} is normal`);
    if (!(peak < 0)) problems.push(`The sound peaks at ${peak} dB and may crackle`);
  }

  const times = await keyTimes(dir, seconds);
  const frames = path.join(dir, 'frames');
  await rm(frames, { recursive: true, force: true });
  await mkdir(frames);
  await Promise.all(times.map((t, i) =>
    run('ffmpeg', ['-v', 'error', '-y', '-ss', t.toFixed(2), '-i', mp4, '-frames:v', '1', '-vf', `scale=${want.tile}:-2`, '-q:v', '3', path.join(frames, `${String(i).padStart(2, '0')}.jpg`)], { signal })));
  const sheet = path.join(dir, 'sheet.jpg');
  await run('ffmpeg', ['-v', 'error', '-y', '-i', path.join(frames, '%02d.jpg'), '-vf', want.grid, '-frames:v', '1', '-q:v', '3', sheet], { signal });
  const poster = path.join(dir, 'poster.jpg');
  await run('ffmpeg', ['-v', 'error', '-y', '-ss', want.poster, '-i', mp4, '-frames:v', '1', '-vf', 'scale=720:-2', '-q:v', '4', poster], { signal });

  try {
    const look = await lookAt(task.type, sheet, times.length, signal, task.content?.format);
    if (!look.ok) problems.push(...(look.problems.length ? look.problems : ['Claude thought it looked broken but did not say why']));
  } catch (err) {
    signal.throwIfAborted();
    if (task.attempt < 3) throw err;
    problems.push(`Claude could not look at it (${err.message}), so please watch it yourself`);
  }
  await step('check', 'done', problems.length ? 'Needs a look' : 'Looks good');
  return { ok: !problems.length, problems, poster: (await readFile(poster)).toString('base64') };
}

/** Times worth looking at: the edit's own key beats, spread over the sheet, or even spacing without them. */
async function keyTimes(dir, seconds) {
  const last = seconds - 0.1;
  if (!existsSync(path.join(dir, 'edit.json'))) return Array.from({ length: SHEET }, (_, i) => (last * i) / (SHEET - 1));
  const edit = await readJson(path.join(dir, 'edit.json'));
  if (edit.check) return Array.from({ length: SHEET }, (_, i) => Math.min(last, edit.check[Math.round(((edit.check.length - 1) * i) / (SHEET - 1))] * edit.B));
  const { stdout } = await run(config.python, [path.join(import.meta.dirname, '../../chess/scripts/keybeats.py'), dir]);
  const beats = stdout.trim().split(/\s+/).map(Number);
  const pick = Array.from({ length: SHEET }, (_, i) => beats[Math.round(((beats.length - 1) * i) / (SHEET - 1))]);
  return pick.map((b) => Math.min(last, b * edit.B));
}
