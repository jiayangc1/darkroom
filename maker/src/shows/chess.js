// The chess show: a format, a song, a game, words and timing, then a Remotion bundle for the render queue.
import { randomInt } from 'node:crypto';
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import config from '../config.js';
import { run } from '../exec.js';
import { prepareSong } from '../songs.js';
import { writeWords } from '../claude.js';
import { direct, FORMATS } from '../formats/direct.js';
import { writeFor } from '../formats/words.js';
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

  const order = await once('format', () => pickFormats(task), (o) => LABEL[o[0]]);
  if (order[0] !== 'phonk') return makeFormat({ task, dir, song, order, py, once, signal });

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
    position: mate.id, credit: source, fen: line.fen, format: 'phonk', theme: plan.theme, line: moves, length: line.length,
    description: [
      words.description, '', `Mate in ${line.length}: ${moves}`, source ? `Position: ${source}` : null, `Song: ${song.artist} - ${song.title}`, '',
      (task.settings.hashtags || []).join(' '),
    ].filter((l) => typeof l === 'string').join('\n').trim(),
  };
}

/**
 * The position as a puzzle, with the king in trouble circled: the start of a mate, or the moment an opening trap has closed.
 * A missing cover only means the platforms use a frame.
 */
async function drawCover(dir, line, theme, signal) {
  try {
    const white = line.attacker === 'w';
    const fen = line.cover_fen || line.fen;
    const [board] = fen.split(' ');
    await writeFile(path.join(dir, 'cover.json'), JSON.stringify({
      fen, flip: !white, theme, big: line.cover_fen ? line.title : `Mate in ${line.length}`, small: `${white ? 'White' : 'Black'} to play`, circle: squareOf(board, white ? 'k' : 'K'),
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

const LABEL = {
  misclick: 'Misclick', opening: 'Opening', trick: 'Quick mate', puzzle: 'Puzzle', anime: 'Manga', soldier: 'Lone soldier', review: 'Game review', kingwalk: 'King walk',
  hungry: 'Hungry piece', arcade: 'Boss fight', phonk: 'Phonk drop',
};

/** Shuffle with the system's random numbers. */
function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * A random format, and what to fall back on when no game fits it. The ones used most recently go last,
 * so a style never comes back within a few videos. The older phonk edit is only used when the owner picks it.
 */
function pickFormats(task) {
  if (task.format && LABEL[task.format]) return [task.format];
  const chosen = (task.settings.formats || []).filter((f) => LABEL[f]);
  const allowed = chosen.length ? chosen : Object.keys(FORMATS);
  const rest = Math.min(4, allowed.length - 1);
  const recent = task.history.map((h) => h.format).filter((f) => allowed.includes(f)).slice(-rest || Infinity);
  return [...shuffle(allowed.filter((f) => !recent.includes(f))), ...allowed.filter((f) => recent.includes(f))];
}

/** One of the ten formats: find a game that suits it, write its words, time it to the song. */
async function makeFormat({ task, dir, song, order, py, once, signal }) {
  const gameFile = path.join(dir, 'game.json');
  const found = await once('mate', async () => {
    let last = null;
    for (const format of order.filter((f) => f !== 'phonk').slice(0, 4)) {
      try {
        await py('game.py', ['--want', FORMATS[format].want, '-o', gameFile, ...(FORMATS[format].mateOnly ? ['--mate-only'] : [])]);
        return { format, id: (await readJson(gameFile)).id };
      } catch (err) {
        signal.throwIfAborted();
        last = err.message;
      }
    }
    throw new Error(`No game could be found: ${last}`);
  }, (m) => (m.format === order[0] ? 'Checked by Stockfish' : `No game fitted that style, so this is ${LABEL[m.format]}`));
  const { format } = found;
  const game = await readJson(gameFile);

  const words = await once('words', () => {
    const hero = format === 'hungry' ? heroPiece(game) : game.moves.at(-1).piece;
    return writeFor(format, { game, song, history: task.history, hero }, signal);
  }, (w) => w.title);

  const plan = await once('plan', async () => {
    const used = task.history.filter((h) => h.format === format).at(-1)?.theme;
    const looks = Array.from({ length: FORMATS[format].looks }, (_, i) => i).filter((i) => `look-${i}` !== used);
    const edit = direct(format, { game, song, words: words.words, handle: task.settings.handle, look: looks[randomInt(looks.length)] });
    await writeFile(path.join(dir, 'edit.json'), JSON.stringify(edit));
    await copyFile(song.wav, path.join(dir, 'song.wav'));
    await py('mix.py', [dir]);
    await rm(path.join(dir, 'song.wav'), { force: true });
    return { look: edit.look, seconds: Math.round(edit.T.end * edit.B) };
  }, (p) => `${LABEL[format]}, ${p.seconds} s`);

  const cover = await drawCover(dir, game, THEMES[randomInt(THEMES.length)], signal);
  await sendBundle(task, dir, ['edit.json', 'eq.json', 'mix.wav'], signal);

  const moves = game.moves.map((m) => m.san).join(' ');
  const shown = words.words;
  return {
    title: words.title, screenTitle: [shown.top, shown.main].filter(Boolean).join(' ') || words.title, wordsBy: words.by, songIds: [song.id], captions: words.captions, cover, song: song.title, artist: song.artist,
    position: game.id, credit: game.credit || game.title || '', fen: game.fen, format, theme: `look-${plan.look}`, line: moves, length: game.length,
    description: [
      words.description, '', game.name ? `${game.title}: ${numbered(moves)}` : `Mate in ${game.length}: ${moves}`, game.credit ? `Position: ${game.credit}` : null, `Song: ${song.artist} - ${song.title}`, '',
      (task.settings.hashtags || []).join(' '),
    ].filter((l) => typeof l === 'string').join('\n').trim(),
  };
}

/** The piece that starts on the hero's square. */
function heroPiece(game) {
  const row = game.fen.split(' ')[0].split('/')[8 - Number(game.hero[1])].replace(/\d/g, (n) => ' '.repeat(Number(n)));
  return row['abcdefgh'.indexOf(game.hero[0])].toLowerCase();
}

const numbered = (moves) => moves.split(' ').map((m, i) => (i % 2 ? m : `${i / 2 + 1}.${m}`)).join(' ');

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
