// Turns a checked game into a timed edit: which beat each move lands on, where the song drops, and what is heard.
// Every format below is one shape that does well in short chess videos. Its drawing code is chess/engine/formats/<id>.js.

const LETTER = { p: 'PAWN', n: 'KNIGHT', b: 'BISHOP', r: 'ROOK', q: 'QUEEN', k: 'KING' };

/** The board at the start, and every move as a piece with a name, so the drawing code can follow it. */
function cast(game) {
  const start = {};
  game.fen.split(' ')[0].split('/').forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else {
        const s = 'abcdefgh'[f] + (8 - r);
        start[(ch === ch.toLowerCase() ? 'b' : 'w') + ch.toLowerCase() + '_' + s] = s;
        f++;
      }
    }
  });
  const at = Object.fromEntries(Object.entries(start).map(([id, s]) => [s, id]));
  const byStart = { ...at };
  const moves = game.moves.map((d, ply) => {
    const from = d.uci.slice(0, 2);
    const to = d.uci.slice(2, 4);
    const id = at[from];
    delete at[from];
    const cap = at[d.ep || to];
    if (d.ep) delete at[d.ep];
    at[to] = id;
    const m = { ply, id, to, san: d.san, side: d.side, color: d.color, cls: d.cls, cp: d.cp, m: d.m, hits: d.hits, dots: d.dots, sac: d.sac, bestsan: d.bestsan };
    if (cap) m.cap = cap;
    if (d.rays) m.rays = d.rays;
    if (d.promo) m.promo = d.color + d.promo;
    if (d.castle) {
      const rook = at[d.castle[0]];
      delete at[d.castle[0]];
      at[d.castle[1]] = rook;
      m.rook = { id: rook, to: d.castle[1] };
    }
    return m;
  });
  const villain = Object.keys(start).find((id) => id[1] === 'k' && id[0] !== game.attacker);
  return { start, moves, villain, hero: byStart[game.hero], finisher: moves.at(-1).id };
}

/**
 * Lay the song under the video so that its drops land on the beats in `drops`. Everything stays on the song's own beat grid.
 * Returns [video beat, song beat, length] pieces.
 */
function layMusic(S, drops, end) {
  const lay = [];
  const put = (v, s, n) => {
    const l = lay.at(-1);
    if (n <= 0) return;
    if (l && Math.abs(l[0] + l[2] - v) < 1e-6 && Math.abs(l[1] + l[2] - s) < 1e-6) l[2] += n;
    else lay.push([v, s, n]);
  };
  const loop = (v, d, n) => { // loud music from a drop, repeating whole bars if that part of the song is short
    const run = Math.max(4, Math.floor(Math.min(d.run, S.beats - d.beat) / 4) * 4);
    for (; n > 1e-6; v += run, n -= run) put(v, d.beat, Math.min(n, run));
  };
  const score = (d, lead) => Math.min(d.quiet_before, 8) * 2 + Math.min(d.run, 16) + (d.beat >= lead ? 12 : 0);
  const first = [...S.drops].sort((a, b) => score(b, drops[0]) - score(a, drops[0]))[0];
  const lead = Math.min(drops[0], first.beat);
  put(drops[0] - lead, first.beat - lead, lead);
  const used = [first.beat];
  let d = first;
  drops.forEach((v, i) => {
    const next = drops[i + 1];
    if (next === undefined) return loop(v, d, end - v);
    const other = S.drops.filter((x) => !used.includes(x.beat));
    const then = (other.length ? other : S.drops).sort((a, b) => score(b, 4) - score(a, 4))[0];
    const hush = Math.min(4, then.beat, Math.max(0, next - v - 2));
    loop(v, d, next - hush - v);
    put(next - hush, then.beat - hush, hush);
    used.push(then.beat);
    d = then;
    return undefined;
  });
  return lay;
}

/** What a format works with: the clock in beats, the cast, and a place to note sounds. */
function desk(game, song) {
  const S = song.analysis;
  const C = cast(game);
  const sound = [];
  const at = {
    // seconds to whole beats, so cuts stay on the grid whatever the tempo
    beats: (sec, min = 1) => Math.max(min, Math.round(sec / S.B)),
    half: (sec) => Math.max(.5, Math.round((sec / S.B) * 2) / 2),
    hear: (k, b, g, more = {}) => sound.push({ k, b, g, ...more }),
    /** Land a move on beat b after d beats of travel. */
    place: (m, b, d, big = .4) => Object.assign(m, { b, d: Math.min(d, b), big }),
  };
  return { game, S, B: S.B, ...C, sound, ...at };
}

const wood = (D, m, g = .5) => {
  D.hear(m.cap ? 'place2' : 'place', m.b, g, { dur: .3 });
  if (m.cap) D.hear('bone', m.b, g * .35, { dur: .3 });
};
const slam = (D, m, k = 1) => {
  D.hear('swipe', m.b - Math.min(m.d, .5), .22 * k);
  D.hear('place2', m.b, .45 * k, { dur: .3 });
  D.hear(k >= 1 ? 'boom' : 'boom2', m.b, .34 * k, { dur: .9 });
  if (m.cap) D.hear('glass', m.b, .22 * k);
};
const rise = (D, b, len, g = .2) => D.hear('riser', b, g, { end: true, len });

// ---------- the formats ----------

/** Ten seconds, a plain board, one lowercase line. The moment the trap closes, the colour and the caption are gone and the song hits. */
function misclick(D) {
  const quick = D.half(.5);
  const slow = D.beats(.95);
  let b = D.half(.6);
  const bite = Math.min(D.game.bite ?? 0, D.moves.length - 2);
  let drop = null;
  for (const m of D.moves) {
    if (m.ply <= bite) b += quick * (m.ply === bite ? 1.5 : 1);
    else if (drop === null) b = drop = Math.ceil(b + D.half(1.3));
    else b += slow;
    D.place(m, b, D.half(m.side === 'A' ? .38 : .2), drop === null ? .2 : .6);
    wood(D, m, drop === null ? .55 : .7);
    if (b === drop) D.hear('boom', b, .5, { dur: 1.2 });
  }
  if (D.game.mate) D.hear('boom', b, .55, { dur: 1.4 });
  return { drops: [drop], end: b + D.beats(2), marks: { drop, bite }, mix: [[0, drop - .02, .34, 1]], sub: 2 };
}

/** The whole opening from move 1 with a rating on every move, a title card before the finish, and a dark, golden close-up on each sacrifice. */
function opening(D) {
  const step = D.beats(.62);
  const hold = D.beats(1.15, 2);
  let b = 1;
  const big = (m) => m.cls === 'brilliant';
  const mine = D.moves.filter((m) => m.side === 'A');
  const finale = mine.findLast(big)?.ply ?? mine.at(-1).ply;
  let wake = Math.min(D.game.bite + 1, mine.find(big)?.ply ?? 99, finale);
  if (wake > finale - 3) wake = mine.find((m) => m.cls !== 'book' && m.ply < finale - 2)?.ply ?? wake; // the title card needs its own moment
  let drop = null;
  let card = null;
  let drop2 = null;
  for (const m of D.moves) {
    const prev = D.moves[m.ply - 1];
    if (m.ply === finale && m.ply > wake + 2) {
      card = b + D.beats(.9);
      b = drop2 = card + D.beats(2.3, 4);
    } else if (m.ply === wake) b = drop = b + D.beats(1.1, 2);
    else if (m.ply < wake) b += m.ply ? step : 0;
    else b += prev && big(prev) ? hold + D.beats(.9) : m.cls === 'mate' ? hold + D.beats(.8) : hold;
    D.place(m, b, D.half(big(m) ? .7 : .34), big(m) ? 1.3 : m.cls === 'mate' ? 1.6 : m.cap ? .7 : .35);
    if (big(m) || m.cls === 'mate') {
      slam(D, m, 1.15);
      rise(D, m.b, Math.min(4, m.b), .16);
    } else wood(D, m, .5);
  }
  if (card !== null) {
    D.hear('boom', card, .5, { dur: 1.4 });
    D.hear('glass2', card + 1, .16);
  } else card = -99;
  return { drops: drop2 ? [drop, drop2] : [drop], end: b + D.beats(2.8), marks: { drop, drop2, card }, sub: 6 };
}

/** "Checkmate in 4 moves" on a bright board: numbered steps, an arrow before every move, nothing else to read. */
function trick(D) {
  const intro = D.beats(1.3, 2);
  let b = intro;
  for (const m of D.moves) {
    if (m.ply) b += m.side === 'A' ? D.beats(1.15, 2) : D.beats(.7);
    if (m.cls === 'mate') b = Math.ceil(b + D.beats(.9));
    D.place(m, b, D.half(.4), m.cls === 'mate' ? 1.5 : m.side === 'A' ? .7 : .3);
    if (m.cls === 'mate') slam(D, m, 1.2);
    else wood(D, m, m.side === 'A' ? .6 : .45);
    if (m.side === 'A') D.hear('swipe2', b - D.half(.8), .14);
  }
  return { drops: b - intro > 9 ? [intro, b] : [intro], end: b + D.beats(2.9), marks: { intro }, sub: 3 };
}

/** A position, a countdown, a king sweating under the board. Then the answer on the drop. */
function puzzle(D) {
  const tick = D.beats(1.05);
  const from = D.beats(1.1);
  const drop = from + tick * 5 + 1;
  for (let i = 0; i < 5; i++) D.hear('place', from + tick * i, .3 + i * .05, { dur: .16, rate: 1.5 });
  rise(D, drop, tick * 2, .22);
  let b = drop;
  for (const m of D.moves) {
    if (m.ply) b += m.side === 'A' ? D.beats(1.15, 2) : D.beats(.75);
    D.place(m, b, D.half(.36), m.cls === 'mate' ? 1.6 : m.side === 'A' ? 1.1 : .4);
    if (m.side === 'A') slam(D, m, m.cls === 'mate' ? 1.2 : .9);
    else wood(D, m);
  }
  return { drops: [drop], end: b + D.beats(2.6), marks: { from, tick, drop }, mix: [[0, drop - .02, .5, .8]], sub: 4 };
}

/** Black and white manga: every attacking move gets its own cut-in panel before it lands. */
function anime(D) {
  const title = D.beats(1.9, 4);
  const cut = D.beats(.95, 2);
  const intro = title + cut;
  let b = intro - cut;
  for (const m of D.moves) {
    const last = m.ply === D.moves.length - 1;
    if (m.side === 'A') b += cut + (last ? D.beats(1.3, 2) : 0) + (m.ply ? D.half(.5) : 0);
    else b += D.beats(.8);
    b = m.side === 'A' ? Math.ceil(b) : b;
    D.place(m, b, D.half(.28), last ? 2 : m.side === 'A' ? 1.2 : .5);
    m.cut = m.side === 'A' ? m.b - cut - (last ? D.beats(.9) : 0) : null;
    if (m.side === 'A') {
      D.hear('swipe2', m.cut, .34, { rate: .8 });
      D.hear('boom2', m.cut + .15, .3, { dur: .5 });
      slam(D, m, last ? 1.3 : 1);
    } else wood(D, m, .5);
  }
  D.hear('boom', .5, .45, { dur: 1.2 });
  return { drops: b - intro > 10 ? [intro, b] : [intro], end: b + D.beats(3), marks: { title, intro }, sub: 3 };
}

/** One piece alone under the moon. Slow, in perspective, with close-ups, until it strikes on the drop. */
function soldier(D) {
  const title = D.beats(3, 6);
  const line = D.beats(1.75, 3);
  let b = title;
  const hero = D.finisher;
  const wake = D.moves.find((m) => m.promo && m.side === 'A')?.ply ?? D.moves.find((m) => m.id === hero)?.ply ?? 0;
  const last = D.moves.length - 1;
  let drop = null;
  for (const m of D.moves) {
    if (m.ply === wake && m.ply !== last) b = drop = b + D.beats(3, 4);
    else if (m.ply === last) b += D.beats(3.4, 5);
    else if (m.ply) b += m.side === 'A' ? line : D.beats(1.3, 2);
    D.place(m, b, D.beats(.55), m.ply === last ? 1.8 : m.ply === wake ? 1.4 : .6);
    if (m.ply === last || m.ply === wake) {
      slam(D, m, 1.2);
      rise(D, m.b, 5, .2);
    } else {
      wood(D, m, .6);
      D.hear('boom2', m.b, .2, { dur: .8 });
    }
  }
  D.hear('boom', 1, .45, { dur: 1.6 });
  return { drops: drop ? [drop, b] : [b], end: b + D.beats(4.2), marks: { title, wake, drop: drop ?? b }, hero, sub: 5 };
}

/** The game review screen: eval bar, engine card, a coach who cannot believe it, and both accuracies at the end. */
function review(D) {
  let b = D.beats(.9);
  const wake = D.moves.find((m) => m.side === 'A' && (m.cls === 'brilliant' || m.cls === 'mate' || m.cls === 'great'))?.ply ?? D.game.bite + 1;
  let drop = null;
  for (const m of D.moves) {
    const prev = D.moves[m.ply - 1];
    const weight = { book: .55, brilliant: 1, blunder: 1.1, mistake: 1, mate: 1.2 }[m.cls] ?? .8;
    if (m.ply) b += D.beats(weight) + (prev.cls === 'brilliant' ? D.beats(.9) : prev.cls === 'blunder' ? D.beats(.5) : 0);
    if (m.ply === wake) b = drop = b + D.beats(.6);
    const loud = m.cls === 'brilliant' || m.cls === 'mate';
    D.place(m, b, D.half(.26), loud ? 1.3 : m.cls === 'blunder' ? .9 : .3);
    wood(D, m, .55);
    if (loud) slam(D, m, 1.1);
    if (m.cls === 'blunder') D.hear('boom2', m.b, .35, { dur: .7 });
  }
  const report = b + D.beats(1.9, 2);
  for (let i = 0; i < 4; i++) D.hear('place', report + .5 + i * .5, .25, { dur: .15, rate: 1.4 });
  return { drops: report - drop > 10 ? [drop, report] : [drop], end: report + D.beats(4), marks: { drop, report }, mix: [[0, drop - .02, .45, .7]], sub: 2 };
}

/** The camera never leaves the king while he is dragged across the board. His whole route lights up at the end. */
function kingwalk(D) {
  const intro = D.beats(1.9, 3);
  let b = intro;
  const last = D.moves.length - 1;
  for (const m of D.moves) {
    if (m.ply) b += m.side === 'A' ? D.beats(.85) : D.beats(.55);
    if (m.ply === 2) b += D.beats(.9);
    if (m.ply === last) b = Math.ceil(b + D.beats(1.6, 2));
    D.place(m, b, D.half(.32), m.ply === last ? 1.8 : m.sac ? 1.3 : m.side === 'A' ? .8 : .45);
    if (m.side === 'A') slam(D, m, m.ply === last ? 1.2 : m.sac ? 1 : .6);
    else wood(D, m, .6);
  }
  return { drops: [intro, b], end: b + D.beats(3.4), marks: { intro }, sub: 6 };
}

/** One greedy piece with a bib and a fork: a title card, its targets, a dinner table half way through, a running count of what it ate. */
function hungry(D) {
  const title = D.beats(2.4, 4);
  const last = D.moves.length - 1;
  const meals = D.moves.filter((m) => m.id === D.hero && m.cap);
  const first = D.moves.find((m) => m.side === 'A').ply;
  const table = meals.length > 1 ? meals[1].ply : null;
  let b = title + D.beats(1.3, 2);
  let drop = null;
  let drop2 = null;
  let feast = -99;
  for (const m of D.moves) {
    if (m.ply === first) drop = b;
    else if (m.ply === table && m.ply !== last) {
      feast = b + D.beats(.6);
      b = drop2 = feast + D.beats(3, 4);
    } else if (m.ply === last) b = Math.ceil(b + D.beats(1.5, 2));
    else b += m.side === 'A' ? D.beats(1.15, 2) : D.beats(.6);
    const eats = m.id === D.hero && m.cap;
    D.place(m, b, D.half(eats ? .5 : .34), m.ply === last ? 1.7 : eats ? 1.2 : m.side === 'A' ? .8 : .35);
    if (m.side === 'A') slam(D, m, m.ply === last ? 1.2 : eats ? 1 : .7);
    else wood(D, m, .5);
    if (eats) D.hear('bone', m.b + .12, .3, { dur: .35 });
  }
  D.hear('boom', .5, .4, { dur: 1.2 });
  if (feast > 0) for (let i = 0; i < 5; i++) D.hear('glass2', feast + 1 + i * .5, .1, { rate: 1 + i * .1 });
  return { drops: drop2 ? [drop, drop2] : [drop], end: b + D.beats(3), marks: { title, feast, feastEnd: feast > 0 ? drop2 - D.beats(.8) : -99 }, hero: D.hero, sub: 6 };
}

/** An arcade boss fight in real pixels. The king's health is how far he still is from mate. */
function arcade(D) {
  const intro = D.beats(2.6, 4);
  let b = intro + 1;
  const last = D.moves.length - 1;
  for (const m of D.moves) {
    if (m.ply) b += m.side === 'A' ? D.beats(1) : D.beats(.7);
    if (m.ply === last && last) b = Math.ceil(b + D.beats(1.8, 3));
    D.place(m, b, D.half(.3), m.ply === last ? 2 : m.side === 'A' ? 1.1 : .4);
    if (m.side === 'A') slam(D, m, m.ply === last ? 1.3 : .9);
    else wood(D, m, .5);
  }
  for (const s of [.5, 1.5]) D.hear('place', s, .35, { dur: .15, rate: 1.8 });
  return { drops: [intro + 1, b], end: b + D.beats(3.2), marks: { intro, finish: last ? b - D.beats(1.8, 3) : b }, sub: 1 };
}

/** Each format: what it is, the game it needs (game.py --want), and how it is timed. */
export const FORMATS = {
  misclick: { want: 'short', direct: misclick, looks: 3 },
  opening: { want: 'long', direct: opening, looks: 5 },
  trick: { want: 'short', direct: trick, looks: 4, mateOnly: true },
  puzzle: { want: 'puzzle', direct: puzzle, looks: 4 },
  anime: { want: 'mate', direct: anime, looks: 4 },
  soldier: { want: 'soldier', direct: soldier, looks: 3 },
  review: { want: 'trap', direct: review, looks: 3 },
  kingwalk: { want: 'walk', direct: kingwalk, looks: 3 },
  hungry: { want: 'hungry', direct: hungry, looks: 4 },
  arcade: { want: 'mate', direct: arcade, looks: 3 },
};

/** The finished edit.json. `look` picks one of the format's colour schemes. */
export function direct(format, { game, song, words, handle, look }) {
  const D = desk(game, song);
  const plan = FORMATS[format].direct(D);
  const moves = D.moves.flatMap(({ rook, ...m }) => (rook ? [m, { ...m, id: rook.id, to: rook.to, rook: true, cap: undefined, rays: undefined }] : [m]));
  const S = song.analysis;
  const shown = D.moves.filter((m) => m.big >= .6).flatMap((m) => [m.b + .4]);
  const spread = Array.from({ length: 6 }, (_, i) => (plan.end * (i + .4)) / 6);
  return {
    version: 2, format, look, sub: plan.sub, position: game.id, fen: game.fen, flip: game.attacker === 'b', attacker: game.attacker, mate: game.mate, B: S.B, O: S.O,
    T: { ...plan.marks, end: plan.end, last: D.moves.at(-1).b }, start: D.start, moves, net: game.net, villain: D.villain, hero: plan.hero || D.finisher, heroName: LETTER[(plan.hero || D.finisher)[1]],
    stats: game.stats, rating: game.rating || null, length: game.length,
    song: { name: song.title, artist: song.artist, lay: layMusic(S, plan.drops, plan.end), mix: plan.mix || [] }, sound: D.sound,
    text: { ...words, handle: handle || '', name: game.name || game.title || '' }, check: [...shown, ...spread].filter((x) => x < plan.end - .2).sort((a, b) => a - b),
  };
}
