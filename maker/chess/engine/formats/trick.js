// "Checkmate in 4 moves": bright, flat and readable. Numbered steps fill up under the board.
import { B, E, H, KING, LAST, PLY, POST, TX, W, X, arrow, back, clamp, drawPieces, fillSq, flying, grid, handle, lastMove, mine, outC, outQ, pick, ready, rgba, round, screen, shake, sparks, sq, squareOf, ss, text, wipe, world, wrap, beatPulse, rng, TAU, ringAt } from './kit.js';

// page, ink, accent, light, dark, arrow
const LOOK = [['#fff3d9', '#23351b', '#e8542f', '#f3f4dc', '#6f9a4b', '#ff8a00'], ['#d7ecff', '#10284a', '#ff4d4d', '#f5faff', '#5b93cf', '#ffb300'], ['#ffdfe8', '#4a1230', '#e3216c', '#fff5f8', '#d9769b', '#7a2bff'], ['#e9e2ff', '#271a52', '#ff5f2e', '#faf8ff', '#8b74d6', '#00b28a']];
const [PAGE, INK, AC, L, D, ARROW] = pick(LOOK), A = PLY.filter(mine), BY = .47, motion = { hop: .25, squash: .32 };
export const init = () => ready('candy', ['Anton', 'Archivo', 'Figtree']);
export function draw(t) {
  const b = t / B, m = lastMove(b), won = b >= LAST.b && E.mate, V = shake({ x: 4, y: 4, z: 122 * (1 + .012 * beatPulse(b)), r: 0, cy: BY }, t, PLY, .6); wipe(PAGE);
  X.save(); X.translate(W / 2, H * BY); X.rotate(t * .05); for (let i = 0; i < 24; i++) { X.rotate(TAU / 24); if (i % 2) { X.fillStyle = rgba(AC, won ? .2 : .07); X.beginPath(); X.moveTo(0, 0); X.lineTo(-190, -1500); X.lineTo(190, -1500); X.fill(); } } X.restore();
  // headline
  const k = back(b / .9), rows = wrap(TX.main, 13).slice(0, 2), size = rows.length > 1 ? 132 : 180; rows.forEach((r, i) => text(X, r, W / 2, (rows.length > 1 ? 135 + i * 140 : 215) + (1 - k) * -60, size, { fill: i === rows.length - 1 ? AC : INK, alpha: clamp(k), max: W - 120 }));
  world(V); X.fillStyle = INK; round(X, -.14, -.14, 8.28, 8.28, .14); X.fill(); X.fillStyle = rgba(INK, .18); round(X, -.08, .1, 8.28, 8.28, .14); X.globalCompositeOperation = 'destination-over'; X.fill(); X.globalCompositeOperation = 'source-over'; grid(L, D, { coords: true });
  if (m) { fillSq(m.from, mine(m) ? ARROW : INK, mine(m) ? .35 : .14); fillSq(m.to, mine(m) ? ARROW : INK, mine(m) ? .55 : .2); } if (m?.rays) fillSq(squareOf(KING, b), '#ff2626', .85);
  const n = A.find((q) => q.b > b), since = PLY[(n?.ply ?? 0) - 1]?.b ?? .6; if (won) E.net.forEach((s, i) => fillSq(s, '#ff2626', .5 * outC((b - LAST.b - i * .15) / .4)));
  drawPieces(X, b, { motion, shadow: .25, size: 1.02, each: (id, o) => { if (won && id === KING) { const q = outC((b - LAST.b - .4) / .8); o.rot = q * 1.5; o.y += q * .05; } } });
  if (n && b > since) arrow([n.p0, n.p1], (b - since) * B / .28, { color: ARROW, w: .2, alpha: .92 * (flying(b) === n ? 1 - ss(n.b0, n.b, b) : 1) });
  if (m?.cap) { sparks(X, ...m.p1, (b - m.b) * B, m.ply, { u: .9, n: 22, color: INK, life: .5, w: .035 }); ringAt(X, ...m.p1, .5 + outC((b - m.b) * B / .4) * .6, .05, AC, 1 - clamp((b - m.b) * B / .4)); }
  // one step for each of the winner's moves
  screen(); const gap = 20, cols = Math.min(4, A.length), w = (W - 120 - gap * (cols - 1)) / cols, h = A.length > 4 ? 104 : 150; A.slice(0, 8).forEach((q, i) => { const x = 60 + (i % cols) * (w + gap), y = 1470 + Math.floor(i / cols) * (h + gap), on = b >= q.b, now = q === n, p = on ? outQ((b - q.b) * B / .35) : 0, s = on ? 1 + .12 * (1 - p) : 1; X.save(); X.translate(x + w / 2, y + h / 2); X.scale(s, s); round(X, -w / 2, -h / 2, w, h, 22); X.fillStyle = on ? (q === LAST && E.mate ? AC : INK) : rgba(INK, .1); X.fill(); if (now) { X.strokeStyle = AC; X.lineWidth = 7; X.stroke(); } text(X, String(i + 1), -w / 2 + 34, -h / 2 + 32, 30, { font: 'Archivo', fill: on ? rgba(PAGE, .7) : rgba(INK, .5) }); text(X, on ? q.san : '?', 0, 12, A.length > 4 ? 56 : 74, { font: 'Anton', fill: on ? PAGE : rgba(INK, .28), max: w - 40 }); X.restore(); });
  if (won) { const e = (b - LAST.b) * B, r = rng(4); for (let i = 0; i < 90; i++) { const x = r() * W, v = 500 + r() * 700, y = -60 - r() * 700 + e * v; X.save(); X.translate(x + Math.sin(e * 3 + i) * 30, y); X.rotate(e * (r() * 8 - 4)); X.fillStyle = [AC, ARROW, INK, D][i % 4]; X.fillRect(-11, -7, 22, 14); X.restore(); } const q = back((b - LAST.b) / .8); X.save(); X.translate(W / 2, H * BY + (sq(squareOf(KING, b))[1] < 4 ? 250 : -250)); X.rotate(-.06); X.scale(q, q); X.fillStyle = AC; round(X, -430, -95, 860, 190, 30); X.fill(); text(X, 'CHECKMATE', 0, 8, 150, { fill: '#fff', max: 780 }); X.restore(); }
  handle(1800, { fill: rgba(INK, .6) }); text(X, TX.sub, W / 2, 1745, 44, { font: 'Figtree', weight: '800', fill: INK, alpha: won ? outC((b - LAST.b - 1) / .5) : 0 });
  return { ...POST, bloom: 0, grade: 0 };
}
