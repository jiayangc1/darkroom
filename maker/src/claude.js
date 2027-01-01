// Asks Claude: words for an edit, a look at a finished video, song ideas. The opening lessons use ask() for their scripts.
// Runs Claude Code on the owner's subscription (CLAUDE_CODE_OAUTH_TOKEN from `claude setup-token`).
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import config from './config.js';
import { run } from './exec.js';

const SYSTEM = 'You are one step in an automated video pipeline. Answer only with the requested structured output.';
// An API key would win over the subscription and be billed, so Claude Code never sees one.
const ENV = { ANTHROPIC_API_KEY: undefined, ANTHROPIC_AUTH_TOKEN: undefined, DISABLE_AUTOUPDATER: '1' };

/** One question, one structured answer: no tools, no settings or memory from the machine, nothing saved. */
export async function ask(schema, content, signal, { effort = 'medium', minutes = 5 } = {}) {
  const message = { type: 'user', message: { role: 'user', content } };
  const jsonSchema = z.toJSONSchema(schema);
  delete jsonSchema.$schema;
  let stdout;
  try {
    ({ stdout } = await run(config.claude, [
      '-p', '--safe-mode', '--strict-mcp-config', '--no-chrome', '--tools', '', '--no-session-persistence', '--model', config.model, '--effort', effort,
      '--system-prompt', SYSTEM, '--json-schema', JSON.stringify(jsonSchema),
      '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
    ], { signal, timeoutMs: minutes * 60_000, env: ENV, cwd: config.dataDir, input: `${JSON.stringify(message)}\n` }));
  } catch (err) {
    stdout = err.stdout; // a failed run still explains itself in its result line
    if (!stdout) throw err;
  }
  const res = stdout.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)).findLast((m) => m.type === 'result');
  if (!res || res.is_error || !res.structured_output) throw new Error(`Claude gave no usable answer: ${String(res?.result || res?.subtype || 'no result').slice(0, 300)}`);
  return schema.parse(res.structured_output);
}

const Tags = z.array(z.string()).describe('Four or five hashtags for this platform without the #, from broad (chess) to specific to this video');

/** What goes under the video on Instagram and TikTok. Each is written for how people use that platform. */
export const Captions = {
  instagram: z.string().describe('Instagram caption: a hook of at most 90 characters on the first line, a blank line, one or two short lines about the idea, a blank line, then a question people can answer in a comment. At most two emoji, no hashtags, at most 500 characters'),
  instagramTags: Tags,
  tiktok: z.string().describe('TikTok caption: one or two casual sentences that make someone watch to the end, with words people search for. At most one emoji, no hashtags, at most 150 characters'),
  tiktokTags: Tags,
};
export const CAPTION_RULE = 'Each platform gets its own words, written for how people use it, not the same text three times. None of them may give the last move away or ask for likes.';

const Words = z.object({
  top: z.string().describe('First on-screen line, capitals, at most 14 characters'),
  main: z.string().describe('Second, big coloured on-screen line, capitals, at most 12 characters'),
  title: z.string().describe('YouTube Shorts title, at most 80 characters, no hashtags'),
  description: z.string().describe('YouTube description: two or three plain sentences. The first says what happens using words people search for, like the mate pattern or "queen sacrifice". No hashtags, no links'),
  ...Captions,
});

/** @param {{ line: object, song: object, history: object[] }} ctx */
export async function writeWords({ line, song, history }, signal) {
  const facts = {
    moves: line.moves.map((m) => m.san).join(' '), sideThatWins: line.attacker === 'w' ? 'White' : 'Black', mateIn: line.length,
    ...line.stats, matingPiece: line.moves.at(-1).piece, from: line.title || line.credit || 'an online game', song: `${song.artist} - ${song.title}`,
  };
  const w = await ask(Words, `Write the words for a short vertical chess video: a forced checkmate cut to a phonk song, pieces slamming on the beat.

What happens in it (checked by an engine, so treat it as fact and claim nothing beyond it):
${JSON.stringify(facts, null, 1)}

The on-screen title is two short lines that read as one phrase and tell this line's story, like "KIDNAP / THE KING" for a king dragged across the board or "SLEEPER / AGENT" when a piece that never moved gives mate. The YouTube title should make a chess player want to see how it ends, without giving the last move away.

${CAPTION_RULE}

Earlier on-screen titles, so this one is different:
${history.slice(-60).map((h) => h.title).filter(Boolean).join('\n') || '(none yet)'}`, signal);
  const top = w.top.trim().toUpperCase();
  const main = w.main.trim().toUpperCase();
  if (!top || !main || top.length > 18 || main.length > 16 || !w.title.trim() || w.title.length > 100) throw new Error('Claude wrote words that do not fit');
  return {
    top, main, title: w.title.trim(), description: w.description.trim(),
    captions: captionsOf(w),
  };
}

const withTags = (words, tags) => {
  const clean = [...new Set(tags.map((t) => t.toLowerCase().replace(/[^\p{L}\p{N}_]/gu, '')).filter(Boolean))].slice(0, 5);
  return `${words.trim()}\n\n${clean.map((t) => `#${t}`).join(' ')}`.trim();
};

export const captionsOf = (w) => ({ instagram: withTags(w.instagram, w.instagramTags), tiktok: withTags(w.tiktok, w.tiktokTags) });

const Look = z.object({
  ok: z.boolean().describe('true when the video is fit to post'),
  problems: z.array(z.string()).describe('What is broken and in which frame, in plain words. Empty when ok.'),
});

const LOOKS = {
  chess: `a finished vertical chess video that is about to be posted automatically. Decide whether anything is visibly broken.

The style is deliberate: tilted and zoomed boards, pieces frozen in mid-air or spinning, motion blur, shards, flashes, glow, rings, colour changes, dim backgrounds, parts of the board outside the frame, cartoon faces on kings, and close-ups of a single piece.

Broken means: a blank or nearly black frame, missing pieces or board, garbled or cut-off title text, text covering the piece that is moving, or the checkmate frame not showing the king.`,
  opening: `a finished, narrated chess opening lesson that is about to be posted automatically. Decide whether anything is visibly broken.

The style is deliberate: a wooden board on the left, a blue background, captions and move names on the right, arrows and coloured squares, chapter title cards that cover the whole frame (possibly caught half way through a tile animation), sad cartoon pieces, and a last frame with empty boxes for YouTube's own end screen.

Broken means: a blank frame, a missing board or pieces, text that is cut off or runs over other text or the board, or an unreadable caption.`,
};

/** How each edit format is meant to look, so its style is not reported as a fault. */
const STYLES = {
  misclick: 'A plain flat board across the middle with black above and below, a mouse cursor, and one lowercase line of text across the board that is meant to overlap the pieces. Later frames are black and white on purpose, without the line.',
  opening: 'Close, tilted views of a grey board with parts outside the frame, a small rating badge on the piece that moved, dark golden close-ups with glowing rings, and one title card with a large emblem over a dimmed board.',
  trick: 'A bright page with a headline on top, a board with an arrow, and numbered boxes below that start as question marks. The last frames have a tilted CHECKMATE banner over part of the board, and confetti.',
  puzzle: 'A board on top and a large cartoon king below it, with a countdown. The text at the top changes when the answer is played.',
  anime: 'Black-and-white manga with one accent colour: speed lines, dot shading, huge pieces with angry eyes in slanted panels that cover the board, and sound words such as BAM.',
  soldier: 'A dark chessboard in perspective at night, seen from low angles, with black bars at the top and bottom, a moon, one piece in a red scarf, and an orange sunrise at the end. Most of the frame is dark on purpose.',
  review: 'A chess site\'s review screen: eval bar on the left, a coloured card with the move\'s rating, a cartoon coach with a speech bubble, a graph, and a results card at the end.',
  kingwalk: 'Close views that follow the king, orange marks where he has been, STEP counters over the board, and a full board with his route at the end.',
  hungry: 'A cartoon piece with a bib and fork on a title card, orange arrows, a strongly coloured board, and a dinner table with pieces on plates.',
  arcade: 'A pixel-art arcade game with health bars, blocky text, scan lines and damage numbers. Text over the board is part of the game.',
};

export async function lookAt(type, sheet, count, signal, format = null) {
  const style = STYLES[format];
  const about = style
    ? `a finished vertical chess video that is about to be posted automatically. Decide whether anything is visibly broken.\n\nThe style is deliberate: ${style} Frames caught mid-move can have motion blur, flashes, sparks or a piece in the air.\n\nBroken means: a blank frame, missing pieces or board, garbled text, or text cut off by the edge of the frame.`
    : LOOKS[type];
  return ask(Look, [
    { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: (await readFile(sheet)).toString('base64') } },
    { type: 'text', text: `These are ${count} frames, in order left to right then top to bottom, from ${about} Report only what you can actually see. If it is merely not to your taste, it is ok.` },
  ], signal);
}

const Ideas = z.object({ songs: z.array(z.object({ artist: z.string(), title: z.string() })) });

const WANTED = {
  phonk: 'well-known phonk, Brazilian funk or montagem tracks for short chess videos. Each needs a hard drop with a quieter moment before it, and should be one that people who watch these edits recognise.',
  background: 'calm instrumental tracks to play quietly under a spoken chess lesson: lo-fi or jazzy beats, about 75 to 95 BPM, no vocals at all, at least two minutes long.',
};

export async function suggestSongs(kind, known, want, signal) {
  const r = await ask(Ideas, `Suggest ${want} ${WANTED[kind]} Name real released tracks only, in their original version.

Already on the list, including ones that did not work, so leave these out:
${known.map((k) => (k.title ? `${k.artist || ''} - ${k.title}` : k.query)).join('\n') || '(none)'}`, signal);
  return r.songs.map((s) => `${s.artist.trim()} - ${s.title.trim()}`);
}
