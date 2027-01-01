// The opening lesson: pick an opening, research it with Stockfish, write and check the script, voice it, then build the bundle.
import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Chess } from 'chess.js';
import { z } from 'zod';
import config from '../config.js';
import { run } from '../exec.js';
import { ask } from '../claude.js';
import { prepareSong } from '../songs.js';
import { dirOf, makeBundle, readJson, sendBundle, steps, Stop } from './common.js';

const HOME = path.join(import.meta.dirname, '../../opening');
const MAX_SPOKEN = 5600; // characters; what a voice-over may cost at most
const FIX_ROUNDS = 6;
const FACT_ROUNDS = 3;
const SEARCH = { SF_PROCS: '1', SF_THREADS: '2' }; // the maker has two cores

const Topic = z.object({
  name: z.string().describe('Full name, like "The Vienna Gambit"'),
  slug: z.string().describe('Lowercase with dashes, like "vienna-gambit"'),
  side: z.enum(['w', 'b']).describe('Who the viewer plays'),
  main: z.string().describe('The defining moves in SAN, like "e4 e5 Nc3 Nf6 f4"'),
});
const Lines = z.object({ lines: z.array(z.string()).describe('Each a full move list from the start position, in SAN without move numbers') });
const Script = z.object({
  video: z.object({
    name: z.string(), title: z.array(z.string()).describe('Exactly two lines'), side: z.enum(['w', 'b']), main: z.string(),
    recap: z.array(z.object({ text: z.string(), pos: z.string().nullable(), line: z.string() })),
    end: z.array(z.string()).describe('Exactly two short lines'),
    thumb: z.object({ piece: z.string(), cross: z.boolean(), text: z.array(z.string()).describe('Exactly two short lines') }),
    youtube: z.object({ title: z.string(), description: z.string() }),
  }),
  chapters: z.array(z.object({ id: z.string(), title: z.string().nullable(), pos: z.string(), text: z.string() })),
});
const Review = z.object({
  mistakes: z.array(z.string()).describe('Each claim that does not match the engine results, and the fix'),
  script: Script.nullable().describe('The whole corrected script, or null when there are no mistakes'),
});

const reference = (name) => readFile(path.join(HOME, 'references', name), 'utf8');
const slugOf = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

function legal(line) {
  const g = new Chess();
  try {
    for (const m of line.trim().split(/\s+/).filter(Boolean)) g.move(m);
    return g.history().join(' ');
  } catch {
    return null;
  }
}

export async function make(task, { signal, step }) {
  const dir = dirOf(task.run);
  await mkdir(path.join(dir, 'audio'), { recursive: true });
  const once = await steps(dir, step);
  const env = { CHESS_CACHE: config.cacheDir, CHESS_SFX: config.sfxDir, ...SEARCH };
  const node = (script, args, minutes = 15, extra = {}) =>
    run(process.execPath, [path.join(HOME, 'scripts', script), ...args], { signal, env: { ...env, ...extra }, timeoutMs: minutes * 60_000 });
  const think = (schema, prompt, effort = 'high') => ask(schema, prompt, signal, { effort, minutes: 20 });
  if (!config.elevenLabsKey) throw new Stop('The voice is not set up yet: ELEVENLABS_API_KEY is missing on the maker');

  const topic = await once('opening', async () => {
    const asked = task.settings.queue?.[0] || null;
    const used = task.history.map((h) => h.title).filter(Boolean);
    const t = await think(Topic, `${asked
      ? `Set up a video lesson about this chess opening, which the channel owner asked for: ${JSON.stringify(asked)}.`
      : 'Pick a popular chess opening, gambit or defence for a video lesson for club players. It needs one trap or payoff that is worth seeing.'}
Choose the side that gives the viewer something to play for.${asked ? '' : `\n\nAlready made, so choose something else:\n${used.join('\n') || '(none yet)'}`}`, 'medium');
    const main = legal(t.main);
    if (!main) throw new Error(`Claude gave illegal moves for ${t.name}`);
    return { ...t, main, slug: slugOf(t.slug || t.name), fromQueue: asked };
  }, (t) => t.name);

  const research = await once('research', async () => {
    let notes = '';
    for (const round of [1, 2, 3]) {
      const { lines } = await think(Lines, `You are preparing a chess lesson on ${topic.name} for ${topic.side === 'w' ? 'White' : 'Black'} (${topic.main}). Before writing anything, you ask Stockfish about positions.

You need to find: the idea of the opening and what it costs; the most common club-level replies and the best answer to each; one trap with a visible payoff (a queen, a mate), including every defence the opponent has inside it; the opponent's best play and the honest verdict there; and the move-order mistake a viewer is likely to make.
${round === 1 ? '' : `\nResults so far (evaluation from White's side, then the best lines):\n${notes}\n`}
List up to 20 ${round === 1 ? '' : 'more '}positions to analyse, each as the full move list that reaches it.${round === 3 ? ' This is the last round, so cover every defence inside the trap and every claim you expect to make. Return an empty list if nothing is missing.' : ''}`);
      const ok = [...new Set(lines.map(legal).filter(Boolean))].slice(0, 20);
      if (ok.length) notes += (await node('analyse.mjs', [...ok, '--pv', '3', '--sec', '4'])).stdout;
    }
    return notes;
  }, (n) => `${n.split('## ').length - 1} positions checked by Stockfish`);

  const words = await once('script', async () => {
    const guide = `${await reference('brief.md')}\n\n${await reference('script-format.md')}`;
    const subject = `The lesson: ${topic.name}, for ${topic.side === 'w' ? 'White' : 'Black'}. Main moves: ${topic.main}\n\nEngine results (evaluation from White's side):\n${research}`;
    let script = await think(Script, `${guide}\n\nA finished example. Copy its structure and rhythm, never its sentences:\n\n${await reference('example-vienna.mjs')}\n\n---\n\n${subject}\n\nWrite the script. Leave slug, credits and tags out; they are added later. In recap items, pos is null when the line continues from the item before.`);
    let report = '';
    const settle = async () => {
      for (let i = 0; i < FIX_ROUNDS; i++) {
        report = await examine(dir, topic, script, node);
        if (!/^(ERRORS|WARNINGS)/m.test(report)) return;
        if (i === FIX_ROUNDS - 1) break;
        script = await think(Script, `${guide}\n\nThis lesson script was checked by a program. Fix everything it lists and change nothing else. Return the whole script.\n\nThe checker said:\n${report}\n\nThe script:\n${JSON.stringify(script)}\n\n${subject}`, 'medium');
      }
      if (/^ERRORS/m.test(report)) throw new Error(`The script still had mistakes after ${FIX_ROUNDS} tries: ${report.slice(0, 300)}`);
    };
    await settle();
    let clean = false;
    for (let i = 0; i < FACT_ROUNDS && !clean; i++) {
      const r = await think(Review, `Fact-check this chess lesson before it is voiced. Go through the narration sentence by sentence. Every claim about a position ("winning", "equal", "three pawns down", "only move", "best", "the engine prefers") must match a number in the checker's printout or the engine results. Every described threat must really be there on the board.

The checker's printout (evaluation in pawns from White's side, material in brackets, after each move shown):
${report}

${subject}

The script:
${JSON.stringify(script)}

If something is wrong, return the whole corrected script, keeping the format rules:
${await reference('script-format.md')}`);
      clean = !r.mistakes.length || !r.script;
      if (!clean) {
        console.log(`[opening] fact check ${i + 1}: ${r.mistakes.length} corrections`);
        script = r.script;
        await settle();
      }
    }
    return { script, sure: clean };
  }, (w) => w.script.video.youtube.title);

  // The script files are rebuilt every time, so a retry on a fresh disk still has them.
  const report = await examine(dir, topic, words.script, node);
  if (/^ERRORS/m.test(report)) throw new Error('The saved script no longer passes its checks');
  const spoken = Number(/(\d+) characters to voice/.exec(report)?.[1]);
  if (!(spoken <= MAX_SPOKEN)) throw new Stop(`The script is too long to voice (${spoken} characters)`);

  await once('voice', async () => {
    await node('tts.mjs', [dir], 15, { ELEVENLABS_API_KEY: config.elevenLabsKey }); // chapters already voiced are skipped
    return { spoken };
  }, () => `${spoken} characters`);

  const music = await once('music', async () => {
    const tracks = [];
    for (const s of task.songs) {
      if (tracks.length === 2) break;
      const p = await prepareSong(s, signal).catch((err) => {
        signal.throwIfAborted();
        console.error(`[opening] ${s.query}: ${err.message}`);
        return { usable: false };
      });
      if (p.usable) tracks.push({ id: s.id, title: p.title, artist: p.artist, source: p.source || null, wav: p.wav });
    }
    if (!tracks.length) throw new Stop('There is no background music to use. Add some under Songs.');
    for (const f of await readdir(path.join(dir, 'audio'))) if (f.startsWith('music')) await rm(path.join(dir, 'audio', f));
    for (const [i, t] of tracks.entries()) await cp(t.wav, path.join(dir, `audio/music${i + 1}${path.extname(t.wav)}`));
    return tracks;
  }, (t) => t.map((x) => x.title).join(', '));

  const plan = await once('plan', async () => {
    await writeScript(dir, topic, words.script, { voice: task.settings.voice, hashtags: task.settings.hashtags, music });
    await node('build.mjs', [dir]);
    await run(config.python, [path.join(HOME, 'scripts/mix.py'), dir], { signal, env, timeoutMs: 10 * 60_000 });
    await run('sh', [path.join(HOME, 'scripts/master.sh'), dir], { signal, timeoutMs: 10 * 60_000 });
    return { seconds: (await readJson(path.join(dir, 'build/timeline.json'))).total };
  }, (p) => `${Math.floor(p.seconds / 60)} min ${Math.round(p.seconds % 60)} s`);

  const files = ['build/timeline.json', 'build/master.wav'];
  const thumbnail = await drawThumbnail(dir, signal);
  await sendBundle(task, dir, files, signal);

  const md = await readFile(path.join(dir, `out/youtube.md`), 'utf8');
  return {
    title: words.script.video.youtube.title, screenTitle: words.script.video.name, description: md.split('# Description\n')[1].trim(), wordsBy: 'claude',
    position: topic.slug, line: topic.main, songIds: music.map((m) => m.id), song: music.map((m) => m.title).join(', '), artist: music.map((m) => m.artist).join(', '),
    fromQueue: topic.fromQueue, thumbnail, length: Math.round(plan.seconds),
    note: words.sure ? null : 'The fact check was still finding things to correct when it stopped, so watch this one before it goes out',
  };
}

/** script.mjs as data only: Claude's words are JSON inside it and never run as code. */
async function writeScript(dir, topic, script, { voice = '', hashtags = [], music = [] } = {}) {
  const v = script.video;
  const video = {
    ...v, slug: topic.slug, side: topic.side, main: topic.main, recap: v.recap.map(({ pos, ...r }) => (pos === null ? r : { ...r, pos })),
    ...(voice ? { voice } : {}), credits: music.length ? `Music: ${music.map((m) => `"${m.title}" by ${m.artist}${m.source ? ` (${m.source})` : ''}`).join(' and ')}` : '',
    youtube: { ...v.youtube, tags: hashtags.join(' ') },
  };
  await writeFile(path.join(dir, 'script.mjs'), `export const video = ${JSON.stringify(video)};\nexport const chapters = ${JSON.stringify(script.chapters)};\n`);
}

/** Everything the checker has to say, plus a few rules of our own in the same form. */
async function examine(dir, topic, script, node) {
  const own = [];
  const v = script.video;
  for (const k of ['title', 'end']) if (v[k].length !== 2) own.push(`video.${k} must have exactly two lines`);
  if (v.thumb.text.length !== 2) own.push('video.thumb.text must have exactly two lines');
  if (!/^[wb][pnbrqk]$/.test(v.thumb.piece)) own.push('video.thumb.piece is a colour and a piece, like "bq"');
  if (v.youtube.title.length > 95) own.push('video.youtube.title is over 95 characters');
  const ids = script.chapters.map((c) => c.id);
  if (new Set(ids).size !== ids.length || !ids.every((id) => /^[a-z0-9-]{1,30}$/.test(id))) own.push('chapter ids must be unique, lowercase letters, numbers and dashes');
  if (own.length) return `ERRORS\n- ${own.join('\n- ')}`;
  await writeScript(dir, topic, script);
  const out = await node('check.mjs', [dir]).then((r) => r.stdout, (err) => {
    if (err.output === undefined) throw err; // stopped or timed out, not a finding
    return err.output.startsWith('ERRORS') ? err.output : `ERRORS\n- ${err.message}`;
  });
  const n = Number(/(\d+) characters to voice/.exec(out)?.[1]);
  return n > MAX_SPOKEN ? `${out}\nWARNINGS\n- ${n} characters is too long; the limit is 4,800` : out;
}

/** The thumbnail is drawn by the same engine, as a single frame in headless Chrome. */
async function drawThumbnail(dir, signal) {
  const out = path.join(dir, 'thumbnail.jpeg');
  if (!existsSync(out)) {
    const bundle = await makeBundle(dir, ['build/timeline.json', 'build/master.wav']);
    await run(process.execPath, [path.join(import.meta.dirname, '../still.js'), bundle, 'OpeningThumb', out], { signal, timeoutMs: 5 * 60_000 });
  }
  return (await readFile(out)).toString('base64');
}
