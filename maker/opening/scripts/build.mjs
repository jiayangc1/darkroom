// Turns script + voice timestamps + evals into build/timeline.json (everything the renderer and the mixer need, in absolute seconds).
import fs from 'fs'; import { Chess, play, move } from './common.mjs'; import { parse, video } from './parse.mjs';
const ev = JSON.parse(fs.readFileSync('build/evals.json')), T = { side: video.side, title: video.title, end2: video.end, thumb: video.thumb, recapItems: video.recap.map((r) => r.text), phrases: [], board: [], ann: [], zoom: [], cards: [], voice: [], quiz: [], recap: [], chapters: [], sfx: [] };
const START = new Chess().fen(), E = (f) => (ev[f] ?? null);
const sides = (g) => g.history().slice(); let t = 0.35, ply = [];
const put = (at, g, mv) => T.board.push({ t: at, fen: g.fen(), san: sides(g), ev: E(g.fen()), check: g.inCheck(), ...(mv ? { mv: { from: mv.from, to: mv.to, p: mv.color + mv.piece, cap: mv.captured ? 1 : 0, castle: mv.flags.includes('k') ? 1 : 0, san: mv.san, c: mv.color } } : {}) });
for (const [ci, c] of parse().entries()) {
  const a = JSON.parse(fs.readFileSync(`audio/${c.id}.json`)); if (a.model === 'draft') T.draft = true; if (a.text !== c.spoken) throw Error('stale voice: ' + c.id);
  const chStart = t; let g = play(c.pos);
  if (c.title) { T.cards.push({ t, d: 2.1, n: ci, title: c.title }); T.sfx.push({ t: t + .05, k: 'swipe' }); put(t + .6, g); t += 1.75; } else put(t - .35, g);
  T.chapters.push({ t: chStart, title: c.title ?? video.name, n: ci, id: c.id });
  const q = c.cues.find((x) => x.cmd.startsWith('quiz')), hold = q ? +q.cmd.split(' ')[1] : 0;
  const cut = q ? (a.e[q.at - 2] + a.s[q.at]) / 2 : Infinity, end = a.e.at(-1);
  const at = (i) => t + a.s[i] + (a.s[i] >= cut ? hold : 0), fin = (i) => t + a.e[i] + (a.s[i] >= cut ? hold : 0);
  if (q) { T.voice.push({ id: c.id, t, from: 0, to: cut }, { id: c.id, t: t + cut + hold, from: cut, to: end + .25 }); T.quiz.push({ t: t + cut + .1, d: hold - .2 }); } else T.voice.push({ id: c.id, t, from: 0, to: end + .25 });
  const movedAt = {};
  const clearAnn = (x) => { for (const n of T.ann) n.end ??= x; };
  const zoom = (x, s, z) => T.zoom.push({ t: x, s, z });
  const auto = (x, [pos, line, gap]) => { if (pos !== null) { g = play(pos); put(x, g); } line.split(' ').forEach((m, i) => { const y = x + .35 + i * gap, mv = move(g, m); put(y, g, mv); T.sfx.push({ t: y, k: mv.captured ? 'cap' : 'move', q: 1 }); }); };
  for (const { cmd, at: i } of c.cues) {
    const [k, ...r] = cmd.split(' '), x = at(i);
    if (k === 'mv') { clearAnn(x); zoom(x, null, 1); const mv = move(g, r[0]); put(x, g, mv); movedAt[i] = mv.color; T.sfx.push({ t: x, k: mv.san.includes('+') ? 'check' : mv.captured ? 'cap' : 'move' }); }
    else if (k === 'pos') { clearAnn(x); zoom(x, null, 1); g = play(r.join(' ')); put(x - .12, g); T.sfx.push({ t: x - .12, k: 'rewind' }); }
    else if (k === 'clr') { clearAnn(x); zoom(x, null, 1); }
    else if (k === 'ar') T.ann.push({ k, t: x, a: r[0], b: r[1], c: r[2] });
    else if (k === 'sq' || k === 'col') T.ann.push({ k, t: x, a: r[0], c: r[1] });
    else if (k === 'sad') { T.ann.push({ k, t: x + .1, a: r[0] }); zoom(x, r[0], 1.45); }
    else if (k === 'boom') T.sfx.push({ t: x + .2, k });
    else if (k === 'zm') zoom(x, r[0], +(r[1] ?? 1.4));
    else if (k === 'card') { const n = video.main.split(' ').length; T.hero = { t: x - .1, end: 0 }; auto(x, ['', video.main, Math.min(.42, 3.2 / n)]); }
    else if (k === 'rc') { T.recap.push({ t: x, n: +r[0] }); const nx = c.cues.find((q) => q.at > i && /^rc/.test(q.cmd)), it = video.recap[+r[0] - 1], room = (nx ? at(nx.at) : t + end) - x; auto(x, [it.pos ?? null, it.line, Math.min(.95, Math.max(.3, (room - .9) / it.line.split(' ').length))]); }
    else if (k === 'end') T.end = x - .15;
  }
  for (const p of c.phrases) T.phrases.push({ ch: ci, t: at(p[0].a), end: fin(p.at(-1).b - 1), w: p.map((w) => ({ x: w.t, k: w.k === 'move' ? (movedAt[w.a] === video.side ? 'mw' : movedAt[w.a] ? 'mb' : 'm') : w.k, t: at(w.a), e: fin(w.b - 1) })) });
  t += end + hold + .55; clearAnn(t); zoom(t, null, 1); if (T.hero && !T.hero.end) T.hero.end = t;
}
T.total = t + 8; T.board.sort((a, b) => a.t - b.t);
T.phrases.forEach((p, i) => { const n = T.phrases[i + 1]; p.out = n && n.ch === p.ch ? n.t : p.end + .5; });
fs.writeFileSync('build/timeline.json', JSON.stringify(T));
const ts = (s) => new Date(s * 1000).toISOString().slice(11, 23).replace('.', ',');
fs.writeFileSync(`out/${video.slug}.srt`, T.phrases.map((p, i) => `${i + 1}\n${ts(p.t)} --> ${ts(Math.min(p.out, p.end + .6))}\n${p.w.map((w) => w.x).join(' ')}\n`).join('\n'));
const stamps = T.chapters.map((c) => `${Math.floor(c.t / 60)}:${String(Math.floor(c.t % 60)).padStart(2, '0')} ${c.title}`), y = video.youtube;
fs.writeFileSync('out/youtube.md', `# Title\n${y.title}\n\n# Description\n${y.description}\n\n${play(video.main).pgn({ newline: ' ' }).replace(/\[.*?\]\s*/g, '').replace(/ \*$/, '')}\n\n${stamps.join('\n')}\n\n${video.credits ? video.credits + '\n' : ''}${y.tags}\n`);
console.log((T.draft ? 'DRAFT VOICE ' : '') + 'total', T.total.toFixed(1) + 's', stamps.join(' | '));
