// The three places the maker asks Claude: words for a video, a look at the finished video, and song ideas.
import { readFile } from 'node:fs/promises';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import config from './config.js';

let client = null;

async function ask(schema, content, effort) {
  client ??= new Anthropic();
  const res = await client.beta.messages.parse({
    model: config.model,
    max_tokens: 16_000,
    // If a safety check declines the request, the API retries it on another model by itself.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort, format: betaZodOutputFormat(schema) },
    messages: [{ role: 'user', content }],
  });
  if (res.stop_reason !== 'end_turn' || !res.parsed_output) throw new Error(`Claude gave no usable answer (${res.stop_reason})`);
  return schema.parse(res.parsed_output);
}

const Words = z.object({
  top: z.string().describe('First on-screen line, capitals, at most 14 characters'),
  main: z.string().describe('Second, big coloured on-screen line, capitals, at most 12 characters'),
  title: z.string().describe('YouTube Shorts title, at most 80 characters, no hashtags'),
  description: z.string().describe('One or two plain sentences for the description, no hashtags, no links'),
});

/** @param {{ line: object, song: object, history: object[] }} ctx */
export async function writeWords({ line, song, history }) {
  const facts = {
    moves: line.moves.map((m) => m.san).join(' '), sideThatWins: line.attacker === 'w' ? 'White' : 'Black', mateIn: line.length,
    ...line.stats, matingPiece: line.moves.at(-1).piece, from: line.title || line.credit || 'an online game', song: `${song.artist} - ${song.title}`,
  };
  const w = await ask(Words, `Write the words for a short vertical chess video: a forced checkmate cut to a phonk song, pieces slamming on the beat.

What happens in it (checked by an engine, so treat it as fact and claim nothing beyond it):
${JSON.stringify(facts, null, 1)}

The on-screen title is two short lines that read as one phrase and tell this line's story, like "KIDNAP / THE KING" for a king dragged across the board or "SLEEPER / AGENT" when a piece that never moved gives mate. The YouTube title should make a chess player want to see how it ends, without giving the last move away.

Earlier on-screen titles, so this one is different:
${history.slice(-60).map((h) => h.title).filter(Boolean).join('\n') || '(none yet)'}`, 'medium');
  const top = w.top.trim().toUpperCase();
  const main = w.main.trim().toUpperCase();
  if (!top || !main || top.length > 18 || main.length > 16 || !w.title.trim() || w.title.length > 100) throw new Error('Claude wrote words that do not fit');
  return { top, main, title: w.title.trim(), description: w.description.trim() };
}

const Look = z.object({
  ok: z.boolean().describe('true when the video is fit to post'),
  problems: z.array(z.string()).describe('What is broken and in which frame, in plain words. Empty when ok.'),
});

export async function lookAt(sheet, count) {
  return ask(Look, [
    { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: (await readFile(sheet)).toString('base64') } },
    { type: 'text', text: `These are ${count} frames, in order left to right then top to bottom, from a finished vertical chess video that is about to be posted automatically. Decide whether anything is visibly broken.

The style is deliberate: tilted and zoomed boards, pieces frozen in mid-air or spinning, motion blur, shards, flashes, glow, rings, colour changes, dim backgrounds, parts of the board outside the frame, cartoon faces on kings, and close-ups of a single piece.

Broken means: a blank or nearly black frame, missing pieces or board, garbled or cut-off title text, text covering the piece that is moving, or the checkmate frame not showing the king. Report only what you can actually see. If it is merely not to your taste, it is ok.` },
  ], 'medium');
}

const Ideas = z.object({ songs: z.array(z.object({ artist: z.string(), title: z.string() })) });

export async function suggestSongs(known, want) {
  const r = await ask(Ideas, `Suggest ${want} well-known phonk, Brazilian funk or montagem tracks for short chess videos. Each needs a hard drop with a quieter moment before it, and should be one that people who watch these edits recognise. Name real released tracks only, in their original version.

Already on the list, including ones that did not work, so leave these out:
${known.map((k) => (k.title ? `${k.artist || ''} - ${k.title}` : k.query)).join('\n') || '(none)'}`, 'medium');
  return r.songs.map((s) => `${s.artist.trim()} - ${s.title.trim()}`);
}
