// Plain board, one lowercase line, real-looking mouse moves. When the trap closes everything turns grey and the caption is gone.
import { B, CLS, E, KING, LAST, MV, POST, T, TX, W, X, drawPieces, fillSq, flying, grid, lastMove, lerp, mine, outC, pick, ready, ringAt, round, screen, shake, sparks, sq, squareOf, ss, text, wipe, world, wrap } from './kit.js';

const LOOK = [['#f0d9b5', '#b58863', '#cdd26a', '#829769'], ['#ebecd0', '#779556', '#f5f682', '#b9ca43'], ['#dee3e6', '#8ca2ad', '#c3d887', '#92b166']];
const [L, D, HOT, DRAG] = pick(LOOK);
const ease = (t) => (t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2), motion = { hop: 0, squash: 0, ease };
export const init = () => ready('classic', ['Figtree']);
const cursor = (x, y, s, down) => { X.save(); X.translate(x, y); X.scale(s * (down ? .9 : 1), s * (down ? .9 : 1)); X.fillStyle = '#fff'; X.strokeStyle = '#111'; X.lineWidth = 1.6; X.lineJoin = 'round'; const p = new Path2D('M0 0 V17 L4 13.2 L6.8 19.6 L9.7 18.3 L7 12 H12.6 Z'); X.fill(p); X.stroke(p); X.restore(); };
/** Where the winner's hand is: resting near its last square, then travelling to the next piece and dragging it. */
function hand(b) {
  const A = MV.filter((m) => mine(m) && !m.rook), f = A.find((m) => b >= m.b0 && b <= m.b); if (f) { const u = ease((b - f.b0) / f.d); return { x: lerp(f.p0[0], f.p1[0], u), y: lerp(f.p0[1], f.p1[1], u), down: true, m: f }; }
  const n = A.find((m) => m.b0 > b), p = A.findLast((m) => m.b < b), from = p ? p.p1 : [7.2, 7.6]; if (!n) return { x: from[0] + .3, y: from[1] + .3 }; const s = Math.max(p?.b ?? 0, n.b0 - .9), u = ss(s, n.b0, b), bow = Math.sin(u * Math.PI) * .25; return { x: lerp(from[0], n.p0[0], u) + bow, y: lerp(from[1], n.p0[1], u) - bow };
}
export function draw(t) {
  const b = t / B, off = b >= T.drop - .5, V = shake({ x: 4, y: 4, z: W / 8, r: 0, cy: .5 }, t, off ? undefined : [], .5), last = lastMove(b), h = hand(b); V.z *= 1 + .05 * ss(T.drop - .5, T.end, b); wipe('#000'); world(V); grid(L, D, { coords: true });
  if (last) { fillSq(last.from, HOT, .75); fillSq(last.to, HOT, .75); }
  if (h.m) { fillSq(h.m.from, DRAG, .8); X.fillStyle = 'rgba(20,60,20,.26)'; for (const s of h.m.dots) { const [x, y] = sq(s); X.beginPath(); X.arc(x, y, .14, 0, 7); X.fill(); } }
  const check = last?.rays && squareOf(KING, b); if (check) { const [x, y] = sq(check), g = X.createRadialGradient(x, y, .1, x, y, .7); g.addColorStop(0, 'rgba(255,0,0,.95)'); g.addColorStop(1, 'rgba(230,0,0,0)'); X.fillStyle = g; X.fillRect(x - .5, y - .5, 1, 1); }
  drawPieces(X, b, { motion, shadow: 0, size: .98, each: (id, o) => { if (flying(b)?.id === id && flying(b).side === 'A') { o.s = 1.12; o.y -= .04; } } });
  if (!off || h.m) cursor(h.x + .02, h.y + .08, .034, h.down);
  if (off) { screen(); X.globalCompositeOperation = 'saturation'; X.fillStyle = '#808080'; X.fillRect(0, 0, W, 1920); X.globalCompositeOperation = 'source-over'; world(V); }
  if (E.mate && b >= LAST.b) { const [x, y] = sq(squareOf(KING, b)), k = outC((b - LAST.b) / .5), yy = y < 1 ? y + .74 : y - .74, xx = Math.min(6.95, Math.max(1.05, x)); fillSq([x, y], '#e0342c', .75 * k); drawPieces(X, b, { motion, shadow: 0, size: .98, each: (id) => id === KING }); X.save(); X.translate(xx, yy); X.scale(k, k); X.fillStyle = '#fff'; round(X, -.95, -.24, 1.9, .48, .24); X.fill(); text(X, 'Checkmate', 0, .015, .3, { font: 'Figtree', weight: '800', fill: '#111', max: 1.8 }); X.restore(); }
  else if (b >= LAST.b) { const [x, y] = LAST.p1; ringAt(X, x, y, .5 + outC((b - LAST.b) / 1.2) * .8, .06, CLS.brilliant[0], 1 - ss(0, 1.2, b - LAST.b)); sparks(X, x, y, (b - LAST.b) * B, 5, { u: .8, color: '#fff' }); }
  screen(); text(X, TX.handle, W / 2, 1920 / 2 - W / 2 - 40, 30, { font: 'Figtree', weight: '600', fill: 'rgba(255,255,255,.6)' });
  if (!off) { const lines = wrap(TX.main, 30); lines.forEach((l, i) => text(X, l, W / 2, 960 + (i - (lines.length - 1) / 2) * 76, 66, { font: 'Figtree', weight: '700', stroke: '#000', sw: .16, max: W - 70 })); }
  const k = Math.exp(-9 * Math.max(0, t - T.drop * B)) * (b >= T.drop ? 1 : 0); return { ...POST, bloom: 0, grade: 0, zoom: k * .05 };
}
