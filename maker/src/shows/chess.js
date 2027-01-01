// The chess show: song, mate, words, plan, then a Remotion bundle for the render queue.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import config from '../config.js';
import { run } from '../exec.js';
import { prepareSong } from '../songs.js';
import { writeWords } from '../claude.js';
import { dirOf, drawStill, readJson, sendBundle, steps, Stop } from './common.js';

const CHESS = path.join(import.meta.dirname, '../../chess');
const MATES_TO_TRY = 5;
const THEMES = ['uranium', 'ultraviolet', 'magma', 'ice', 'rose', 'toxicgold'];
const PIECES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

export async function make(task, { signal, step }) {
  const dir = dirOf(task.run);
  await mkdir(dir, { recursive: true });
  const env = { CHESS_CACHE: config.cacheDir, CHESS_STATE: dir, CHESS_SFX: config.sfxDir };
  const py = (script, args, timeoutMs = 5 * 60_000) => run(config.python, [path.join(CHESS, 'scripts', script), ...args], { signal, env, timeoutMs });
  await writeFile(path.join(dir, 'history.json'), JSON.stringify(task.history));

  const once = await steps(dir, step);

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

  const cover = await drawCover(dir, line, plan.theme, signal);
  await sendBundle(task, dir, ['edit.json', 'eq.json', 'mix.wav'], signal);

  const moves = line.moves.map((m) => m.san).join(' ');
  const source = line.title || (line.credit ? line.credit.replace(/^lichess/, 'https://lichess') : '');
  return {
    title: words.title, screenTitle: `${words.top} ${words.main}`, wordsBy: words.by, songIds: [song.id], captions: words.captions, cover, song: song.title, artist: song.artist,
    position: mate.id, credit: source, fen: line.fen, theme: plan.theme, line: moves, length: line.length,
    description: [
      words.description, '', `Mate in ${line.length}: ${moves}`, source ? `Position: ${source}` : null, `Song: ${song.artist} - ${song.title}`, '',
      (task.settings.hashtags || []).join(' '),
    ].filter((l) => typeof l === 'string').join('\n').trim(),
  };
}

/** The starting position as a puzzle, with the king in trouble circled. A missing cover only means the platforms use a frame. */
async function drawCover(dir, line, theme, signal) {
  try {
    const white = line.attacker === 'w';
    const [board] = line.fen.split(' ');
    await writeFile(path.join(dir, 'cover.json'), JSON.stringify({
      fen: line.fen, flip: !white, theme, big: `Mate in ${line.length}`, small: `${white ? 'White' : 'Black'} to play`, circle: squareOf(board, white ? 'k' : 'K'),
    }));
    return await drawStill(dir, ['cover.json'], 'EditCover', 'cover.jpeg', signal);
  } catch (err) {
    signal.throwIfAborted();
    console.error(`[cover] none: ${err.message}`);
    return null;
  }
}

function squareOf(board, piece) {
  const rows = board.split('/').map((r) => r.replace(/\d/g, (n) => '.'.repeat(Number(n))));
  const r = rows.findIndex((x) => x.includes(piece));
  return 'abcdefgh'[rows[r].indexOf(piece)] + (8 - r);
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
