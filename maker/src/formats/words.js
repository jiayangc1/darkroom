// What is written on and under each kind of video. Claude writes it; every format also has plain words for a day Claude can't be reached.
import { z } from 'zod';
import { ask, CAPTION_RULE, Captions, captionsOf } from '../claude.js';

const PIECE = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const caps = (s) => s.toUpperCase();
const field = (about, max) => ({ about, max });

/** Words drawn by each format: what each line is for and how long it may be, and a fallback made from the facts. */
const LINES = {
  misclick: {
    idea: 'a ten-second clip of a plain board. One lowercase line sits across it until the trap closes, then the board goes grey and silent of words. The line is what the winner would type to a friend: dry, short, true to what happens, like "he kept copying my moves.." or "he thought i misclicked".',
    fields: { main: field('the line across the board, all lowercase, no full stop, at most one emoji at the end', 36) },
    plain: (f) => ({ main: f.hook }),
  },
  opening: {
    idea: 'a full opening with a rating on every move and a title card before the finish.',
    fields: { main: field('the hook shown in the first second, capitals, like "THIS SHOULD BE BANNED"', 24), sub: field('a few words under the opening\'s name on the title card, capitals, like "ONE KNIGHT FOR EVERYTHING"', 26) },
    plain: () => ({ main: 'THIS SHOULD BE BANNED', sub: 'OPENING TRAP' }),
  },
  trick: {
    idea: 'a bright step-by-step clip that teaches one fast checkmate. The headline already says how many moves it takes.',
    fields: { sub: field('a tiny line at the end that makes people save or send it, lowercase', 30) },
    plain: () => ({ sub: 'save this one' }),
    fixed: (f) => ({ main: `CHECKMATE IN ${f.length} MOVES` }),
  },
  puzzle: {
    idea: 'a find-the-mate puzzle with a five-beat countdown, then the answer.',
    fields: {},
    plain: () => ({}),
    fixed: (f) => ({ main: f.rating ? `rated ${f.rating}. can you find it?` : 'can you find it in time?' }),
  },
  anime: {
    idea: 'a black-and-white manga fight where each attacking move gets its own panel. The title is two shouted lines that read as one phrase, like "NO ESCAPE, / YOUR MAJESTY".',
    fields: { top: field('first line of the title, capitals', 14), main: field('second, bigger line, capitals', 13) },
    plain: (f) => (f.queenSac ? { top: 'GO ON.', main: 'TAKE HER' } : { top: 'THERE IS', main: 'NO ESCAPE' }),
  },
  soldier: {
    idea: 'a slow, moonlit, cinematic edit about one piece (the one that gives mate) alone against the enemy king. The title works like a film title, like "THE LAST / SOLDIER".',
    fields: { top: field('small first line, capitals', 14), main: field('big second line, one word if possible, capitals', 11) },
    plain: (f) => ({ top: 'THE LAST', main: caps(f.finisher) }),
  },
  review: {
    idea: 'a parody of a chess site\'s game review, with a coach who reacts to each move. The header is what the owner would caption it.',
    fields: { main: field('the header, lowercase, one short sentence in the winner\'s voice', 42) },
    plain: (f) => ({ main: f.hook }),
  },
  kingwalk: {
    idea: 'the camera follows the losing king as he is dragged across the board. Two captions: one before it starts, one at the end that finishes the thought, like "he took my queen" then "so i took his king for a walk".',
    fields: { top: field('first caption, lowercase, at most one emoji', 30), main: field('closing caption, lowercase', 34) },
    plain: (f) => (f.queenSac ? { top: 'he took my queen 💀', main: 'so i took his king for a walk' } : { top: 'his king felt safe', main: 'so i took him for a walk' }),
  },
  hungry: {
    idea: 'one greedy piece with a bib and a fork eats its way to checkmate. The title is fixed as "THE <adjective> / <PIECE>".',
    fields: { top: field('"THE" and one adjective about appetite, capitals, like THE HUNGRY', 14), sub: field('shown over the dinner table, capitals, like DINNER TIME', 14) },
    plain: () => ({ top: 'THE HUNGRY', sub: 'DINNER TIME' }),
    fixed: (f) => ({ main: caps(f.hero) }),
  },
  arcade: {
    idea: 'an arcade boss fight in pixels: the king is the boss and every attacking move takes health off him.',
    fields: { main: field('the name of this stage, capitals, like KING HUNT', 13) },
    plain: () => ({ main: 'KING HUNT' }),
    fixed: () => ({ top: 'FINAL STAGE' }),
  },
};

/** The facts a writer may use. The engine checked all of them. */
function factsOf(game, song, edit) {
  const finisher = PIECE[game.moves.at(-1).piece];
  const rate = { brilliant: '!!', great: '!', inaccuracy: '?!', mistake: '?', blunder: '??' };
  return {
    opening: game.name || undefined, hook: game.hook, winner: game.attacker === 'w' ? 'White' : 'Black', length: game.length, endsInMate: game.mate,
    moves: game.moves.map((m) => m.san + (rate[m.cls] || '')).join(' '), deciding: game.bite === undefined ? undefined : `the losing side's big mistake is ${game.moves[game.bite].san}`,
    queenSac: game.stats.queen_sac, sacrifices: game.stats.sacs, kingSteps: game.stats.king_walk, rating: game.rating || undefined, finisher, hero: edit.hero, heroCaptures: game.stats.hero_captures,
    from: game.credit ? 'an online game' : game.title, song: `${song.artist} - ${song.title}`,
  };
}

/** Plain titles for the day Claude can't be reached. */
const plainTitle = (format, f) => ({
  misclick: f.hook, opening: `The ${f.opening} should be banned...`, trick: `Checkmate in ${f.length} moves`, puzzle: `Mate in ${f.length}. Can you find it?`, review: f.hook,
  kingwalk: 'i took his king for a walk', hungry: `The hungry ${f.hero}`, soldier: `The last ${f.finisher}`,
}[format] || `Mate in ${f.length}. Did you see it?`);

/** @returns {{ words: object, title: string, description: string, captions?: object, by: 'claude' | 'template' }} */
export async function writeFor(format, { game, song, history, hero }, signal) {
  const L = LINES[format];
  const facts = factsOf(game, song, { hero: PIECE[hero] });
  const fixed = L.fixed?.(facts) || {};
  try {
    const shape = Object.fromEntries(Object.entries(L.fields).map(([k, f]) => [k, z.string().describe(`${f.about}. At most ${f.max} characters.`)]));
    const Words = z.object({
      ...shape,
      title: z.string().describe('The title of the post, at most 70 characters, no hashtags. Short and human, the way chess edit channels write them: "stop copying me", "This Opening Should Be Banned...", "he shouldn\'t have taken it". At most one emoji. Never give away the last move.'),
      description: z.string().describe('YouTube description: two or three plain sentences. The first says what happens using words people search for, like the opening, the mate pattern or "queen sacrifice". No hashtags, no links'),
      ...Captions,
    });
    const w = await ask(Words, `Write the words for a short vertical chess video. This one is ${L.idea}

What happens in it, checked by an engine. Treat it as fact and claim nothing beyond it:
${JSON.stringify(facts, null, 1)}

${CAPTION_RULE}

Titles already used on this channel, so this one is different:
${history.slice(-60).map((h) => h.title).filter(Boolean).join('\n') || '(none yet)'}`, signal);
    const words = { ...fixed };
    for (const [k, f] of Object.entries(L.fields)) {
      words[k] = w[k].trim();
      if (!words[k] || words[k].length > f.max + 6) throw new Error(`Claude wrote a line that does not fit: ${words[k]}`);
      if (/capitals/.test(f.about)) words[k] = caps(words[k]);
    }
    if (!w.title.trim() || w.title.length > 95) throw new Error('Claude wrote a title that does not fit');
    return { words, title: w.title.trim(), description: w.description.trim(), captions: captionsOf(w), by: 'claude' };
  } catch (err) {
    signal.throwIfAborted();
    console.error(`[words] using the template: ${err.message}`);
    const by = facts.endsInMate ? `${facts.winner} gives checkmate with the ${facts.finisher}.` : `${facts.winner} wins the game on the spot.`;
    return { words: { ...L.plain(facts), ...fixed }, title: plainTitle(format, facts), description: `${facts.opening ? `${facts.opening}: ` : ''}${by}`, by: 'template' };
  }
}
