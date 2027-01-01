// The chess show: song, mate, words, plan, then a Remotion bundle for the render queue.
import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import config from '../config.js';
import { run } from '../exec.js';
import { prepareSong } from '../songs.js';
import { writeWords, lookAt } from '../claude.js';
import { uploadBundle } from '../api.js';

const CHESS = path.join(import.meta.dirname, '../../chess');
const MATES_TO_TRY = 5;
const THEMES = ['uranium', 'ultraviolet', 'magma', 'ice', 'rose', 'toxicgold'];
const PIECES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

export class Stop extends Error {} // no point trying again

const readJson = async (f) => JSON.parse(await readFile(f, 'utf8'));
const dirOf = (run) => path.join(config.workDir, `${run.id}-${run.take}`);

export async function make(task, { signal, step }) {
  const dir = dirOf(task.run);
  await mkdir(dir, { recursive: true });
  const env = { CHESS_CACHE: config.cacheDir, CHESS_STATE: dir, CHESS_SFX: config.sfxDir };
  const py = (script, args, timeoutMs = 5 * 60_000) => run(config.python, [path.join(CHESS, 'scripts', script), ...args], { signal, env, timeoutMs });
  await writeFile(path.join(dir, 'history.json'), JSON.stringify(task.history));

  // Results of finished steps stay on disk, so a retry continues where it stopped.
  const doneFile = path.join(dir, 'done.json');
  const done = existsSync(doneFile) ? await readJson(doneFile) : {};
  const once = async (name, fn, describe) => {
    if (!done[name]) {
      await step(name, 'running');
      done[name] = await fn();
      await writeFile(doneFile, JSON.stringify(done));
    }
    await step(name, 'done', describe(done[name]));
    return done[name];
  };

  const song = await once('song', async () => {
    if (!task.songs.length) throw new Stop('There is no song left to use. Add songs, or turn on automatic top-up.');
    let last = null;
    for (const s of task.songs) {
      try {
        const p = await prepareSong(s, signal);
        if (p.usable) return { id: s.id, title: p.title, artist: p.artist, bpm: p.bpm, wav: p.wav, analysis: p.analysis };
        last = p.reason;
      } catch (err) {
        signal.throwIfAborted();
        last = err.message;
      }
    }
    throw new Error(`No song could be prepared: ${last}`);
  }, (s) => `${s.artist} - ${s.title}`);

  const mate = await once('mate', async () => {
    await py('find_position.py', ['--count', String(MATES_TO_TRY)]);
    const found = (await readJson(path.join(dir, 'candidates.json'))).slice(0, MATES_TO_TRY);
    for (const c of found) {
      try {
        await py('find_position.py', ['--use', c.id, '-o', path.join(dir, 'line.json')]); // fails unless Stockfish agrees
        return { id: c.id };
      } catch {
        signal.throwIfAborted();
      }
    }
    throw new Error(`None of ${found.length} positions could be proven by Stockfish`);
  }, () => 'Checked by Stockfish');
  const line = await readJson(path.join(dir, 'line.json'));

  const words = await once('words', async () => {
    try {
      return { ...(await writeWords({ line, song, history: task.history }, signal)), by: 'claude' };
    } catch (err) {
      signal.throwIfAborted();
      console.error(`[words] using the template: ${err.message}`);
      return { ...templateWords(line), by: 'template' };
    }
  }, (w) => `${w.top} ${w.main}`);

  const plan = await once('plan', async () => {
    await writeFile(path.join(dir, 'song.json'), JSON.stringify(song.analysis));
    await py('plan.py', [
      path.join(dir, 'line.json'), path.join(dir, 'song.json'), '--wav', song.wav, '--dir', dir, `--theme=${pickTheme(task)}`,
      `--title=${words.top}`, `--main=${words.main}`, `--song-name=${song.title}`, `--artist=${song.artist}`, `--handle=${task.settings.handle || ''}`,
    ]);
    await py('audio.py', [dir]);
    return { theme: (await readJson(path.join(dir, 'edit.json'))).theme };
  }, (p) => p.theme);

  const bundle = path.join(dir, 'bundle');
  const archive = path.join(dir, 'bundle.tar.gz');
  if (!existsSync(path.join(CHESS, 'bundle/index.html'))) throw new Stop('The chess bundle is not built. Run: npm run build:chess -w maker');
  await rm(bundle, { recursive: true, force: true });
  await cp(path.join(CHESS, 'bundle'), bundle, { recursive: true });
  await mkdir(path.join(bundle, 'public/job'), { recursive: true });
  for (const f of ['edit.json', 'eq.json', 'mix.wav']) await cp(path.join(dir, f), path.join(bundle, 'public/job', f));
  await run('tar', ['-czf', archive, '-C', bundle, '.'], { signal, env: { COPYFILE_DISABLE: '1' } });
  await uploadBundle(task.id, archive);
  await rm(bundle, { recursive: true, force: true });
  await rm(archive, { force: true });

  const moves = line.moves.map((m) => m.san).join(' ');
  const source = line.title || (line.credit ? line.credit.replace(/^lichess/, 'https://lichess') : '');
  return {
    title: words.title, screenTitle: `${words.top} ${words.main}`, wordsBy: words.by, songId: song.id, song: song.title, artist: song.artist,
    position: mate.id, credit: source, fen: line.fen, theme: plan.theme, line: moves, length: line.length,
    description: [
      words.description, '', `Mate in ${line.length}: ${moves}`, source ? `Position: ${source}` : null, `Song: ${song.artist} - ${song.title}`, '',
      (task.settings.hashtags || []).join(' '),
    ].filter((l) => typeof l === 'string').join('\n').trim(),
  };
}

/** One of the owner's themes (or any), the one used longest ago. */
function pickTheme(task) {
  const allowed = task.settings.themes?.length ? task.settings.themes : THEMES;
  const lastUsed = (t) => task.history.findLastIndex((h) => h.theme === t);
  return [...allowed].sort((a, b) => lastUsed(a) - lastUsed(b))[0];
}

/** Plain words for the day Claude can't be reached. */
function templateWords(line) {
  const piece = PIECES[line.moves.at(-1).piece];
  const [top, main] = line.stats.castle ? ['CASTLED', 'INTO MATE'] : line.stats.queen_sac ? ['QUEEN?', 'TAKE IT'] : line.stats.king_walk >= 4 ? ['NOWHERE', 'TO RUN'] : [`THE ${piece.toUpperCase()}`, 'DECIDES'];
  return {
    top, main, title: `Mate in ${line.length}${line.stats.queen_sac ? ' after a queen sacrifice' : ''}. Did you see it?`,
    description: `A forced mate in ${line.length}, finished by the ${piece}.`,
  };
}

const SHEET = 12;

/** Look over the finished video. Anything doubtful is reported, never fixed silently. */
export async function check(task, { signal, step }) {
  const dir = dirOf(task.run);
  await mkdir(dir, { recursive: true });
  await step('check', 'running');
  const mp4 = path.join(dir, 'out.mp4');
  const res = await fetch(task.videoUrl, { signal: AbortSignal.any([signal, AbortSignal.timeout(5 * 60_000)]) });
  if (!res.ok) throw new Error(`Could not download the render (${res.status})`);
  await writeFile(mp4, Buffer.from(await res.arrayBuffer()));

  const problems = [];
  const probe = JSON.parse((await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', mp4], { signal })).stdout);
  const v = probe.streams.find((s) => s.codec_type === 'video');
  const seconds = Number(probe.format.duration);
  if (v?.width !== 1080 || v?.height !== 1920) problems.push(`The picture is ${v?.width}x${v?.height}, not 1080x1920`);
  const expected = task.video ? task.video.frames / task.video.fps : null;
  if (expected && Math.abs(seconds - expected) > 0.5) problems.push(`It is ${seconds.toFixed(1)} s long instead of ${expected.toFixed(1)} s`);
  if (!probe.streams.some((s) => s.codec_type === 'audio')) problems.push('It has no sound');
  else {
    const { output } = await run('ffmpeg', ['-hide_banner', '-nostats', '-i', mp4, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { signal });
    const loud = Number(/I:\s+(-?[\d.]+) LUFS/.exec(output.slice(output.lastIndexOf('Summary:')))?.[1]);
    const peak = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(output.slice(output.lastIndexOf('Summary:')))?.[1]);
    if (!(loud > -17 && loud < -6)) problems.push(`The sound is at ${loud} LUFS; about -11 is normal`);
    if (!(peak < 0)) problems.push(`The sound peaks at ${peak} dB and may crackle`);
  }

  const times = await keyTimes(dir, seconds);
  const frames = path.join(dir, 'frames');
  await rm(frames, { recursive: true, force: true });
  await mkdir(frames);
  await Promise.all(times.map((t, i) =>
    run('ffmpeg', ['-v', 'error', '-y', '-ss', t.toFixed(2), '-i', mp4, '-frames:v', '1', '-vf', 'scale=360:-2', '-q:v', '3', path.join(frames, `${String(i).padStart(2, '0')}.jpg`)], { signal })));
  const sheet = path.join(dir, 'sheet.jpg');
  await run('ffmpeg', ['-v', 'error', '-y', '-i', path.join(frames, '%02d.jpg'), '-vf', 'tile=4x3', '-frames:v', '1', '-q:v', '3', sheet], { signal });
  const poster = path.join(dir, 'poster.jpg');
  await run('ffmpeg', ['-v', 'error', '-y', '-ss', '0.8', '-i', mp4, '-frames:v', '1', '-vf', 'scale=720:-2', '-q:v', '4', poster], { signal });

  try {
    const look = await lookAt(sheet, times.length, signal);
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
  const { stdout } = await run(config.python, [path.join(CHESS, 'scripts/keybeats.py'), dir]);
  const beats = stdout.trim().split(/\s+/).map(Number);
  const pick = Array.from({ length: SHEET }, (_, i) => beats[Math.round(((beats.length - 1) * i) / (SHEET - 1))]);
  return pick.map((b) => Math.min(last, b * edit.B));
}
