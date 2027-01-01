// Black-and-white manga. Each attacking move gets a cut-in panel with the piece, speed lines and hand lettering, then lands on an inked board.
import { B, H, KING, LAST, PLY, POST, T, TAU, TX, W, X, back, clamp, drawPieces, face, fillSq, flashes, flying, grid, handle, hex, inQ, keyOf, lastMove, lerp, makeCam, frame, mine, outC, outQ, pick, ready, rng, screen, shake, sq, squareOf, ss, stand, text, wipe, world } from './kit.js';

const RED = pick(['#e5141f', '#1557ff', '#ff6a00', '#c4119b']), NAME = { p: 'PAWN', n: 'KNIGHT', b: 'BISHOP', r: 'ROOK', q: 'QUEEN', k: 'KING' }, motion = { hop: .55, squash: .4 };
const keys = [[0, 4, 4, 128, -5, 3]];
PLY.forEach((m, i) => { const s = i % 2 ? 1 : -1, [x, y, z] = frame([m.p0, m.p1, sq(squareOf(KING, m.b))], { pad: 2.6, lo: 138, hi: 235 }); keys.push([m.b0 - .3, x, y, z, 4 * s, 7], [m.b + .7, x, y, z * .93, -2 * s, 2]); });
keys.push([LAST.b, ...frame([sq(squareOf(KING, 999)), LAST.p1], { pad: 2.4, hi: 290 }), -6, 9], [LAST.b + 2, ...frame([sq(squareOf(KING, 999)), LAST.p1], { pad: 2.8, hi: 250 }), 3, 1.2]);
const cam = makeCam(keys);
let tone = null;
export const init = async () => {
  await ready('ink', ['Bangers', 'Anton', 'Archivo', 'Figtree']);
  const c = new OffscreenCanvas(18, 18), x = c.getContext('2d'); x.fillStyle = '#000'; for (const [a, b] of [[4.5, 4.5], [13.5, 13.5]]) { x.beginPath(); x.arc(a, b, 3.1, 0, TAU); x.fill(); } tone = X.createPattern(c, 'repeat');
};
/** Speed lines towards a point, redrawn on twos like hand animation. */
function speed(x, y, r0, n, seed, color, len = 1500) { const r = rng(seed); X.fillStyle = color; for (let i = 0; i < n; i++) { const a = r() * TAU, w = .004 + r() * .02, q = r0 * (.8 + r() * .9); X.beginPath(); X.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q); X.lineTo(x + Math.cos(a - w) * len, y + Math.sin(a - w) * len); X.lineTo(x + Math.cos(a + w) * len, y + Math.sin(a + w) * len); X.fill(); } }
const burst = (x, y, r, n, seed) => { const q = rng(seed); X.beginPath(); for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n, k = i % 2 ? r * .62 : r * (.9 + q() * .5); X.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k); } X.closePath(); };
const shout = (s, x, y, size, rot, k, fill = '#fff', font = 'Bangers') => { X.save(); X.translate(x, y); X.rotate(rot); X.scale(k, k); text(X, s, 0, 0, size, { font, fill, stroke: '#000', sw: .2, max: W - 140 }); X.restore(); };
function cutIn(m, b, t) {
  const d = b - m.cut, len = m.b - m.cut, last = m === LAST, k = outQ(d / .45), out = inQ((b - (m.b - .42)) / .42), dir = m.ply % 4 ? 1 : -1, two = Math.floor(t * 12); if (d < 0 || b > m.b) return; screen(); X.save(); X.translate(dir * ((1 - k) * 1300 + out * -1500), 0);
  const top = last ? -50 : 330, bot = last ? H + 50 : 1560, lean = last ? 0 : 130 * dir; X.beginPath(); X.moveTo(-60, top + lean); X.lineTo(W + 60, top - lean); X.lineTo(W + 60, bot - lean); X.lineTo(-60, bot + lean); X.closePath(); X.fillStyle = last ? RED : '#fff'; X.fill(); X.lineWidth = 22; X.strokeStyle = '#000'; X.stroke(); X.save(); X.clip();
  const key = keyOf(m.id, b), x = W / 2 + dir * (30 + d * 16), y = last ? 1010 : 985; X.globalAlpha = .9; X.fillStyle = tone; X.globalAlpha = .28; X.fillRect(0, last ? 1250 : 1150, W, 900); X.globalAlpha = 1; speed(x, y - 60, last ? 440 : 400, 130, two + m.ply * 50, last ? '#fff' : '#000');
  X.save(); X.translate(x, y); const z = (last ? 1130 : 920) * (1 + d / len * .12); X.rotate(-.06 * dir + Math.sin(two) * .006); stand(X, key, z); face(X, key, 'angry', { size: z, ink: key[0] === 'w' ? '#000' : '#fff' }); X.restore(); X.restore();
  shout(`${NAME[key[1]]}!`, W / 2 - dir * 40, last ? 330 : top + 130, last ? 250 : 210, -.09 * dir, back((d - .25) / .5), last ? '#fff' : RED); if (d > .7) shout(m.san, W / 2 + dir * 210, last ? 1660 : bot - 130, 170, .07 * dir, back((d - .7) / .4), '#fff', 'Anton'); X.restore();
}
export function draw(t) {
  const b = t / B, m = lastMove(b), fl = flashes(t, 8), V = shake(cam(t), t, PLY, 1.3), two = Math.floor(t * 12); wipe('#fff'); X.fillStyle = tone; X.globalAlpha = .22; X.fillRect(0, 0, W, H); X.globalAlpha = 1; speed(W / 2, H / 2, 620, 70, two, 'rgba(0,0,0,.5)');
  world(V); grid('#ffffff', '#b9b9b9', { edge: '#000' }); X.strokeStyle = '#000'; X.lineWidth = .05; X.strokeRect(0, 0, 8, 8); X.lineWidth = .012; for (let i = 1; i < 8; i++) { X.beginPath(); X.moveTo(i, 0); X.lineTo(i, 8); X.moveTo(0, i); X.lineTo(8, i); X.stroke(); }
  if (m) { fillSq(m.from, RED, .3); if (m.side === 'A') fillSq(m.to, RED, .95); else fillSq(m.to, '#000000', .35); } const king = squareOf(KING, b); if (m?.rays && mine(m)) { const [x, y] = sq(king); X.fillStyle = '#000'; burst(x, y, .95, 11, two); X.fill(); X.fillStyle = '#fff'; burst(x, y, .8, 11, two); X.fill(); }
  const f = flying(b); if (f) { X.strokeStyle = '#000'; for (let i = -3; i <= 3; i++) { const u = clamp((b - f.b0) / f.d), nx = -(f.p1[1] - f.p0[1]), ny = f.p1[0] - f.p0[0], l = Math.hypot(nx, ny) || 1, o = i * .11; X.lineWidth = .035; X.beginPath(); X.moveTo(f.p0[0] + nx / l * o, f.p0[1] + ny / l * o); X.lineTo(lerp(f.p0[0], f.p1[0], u * .8) + nx / l * o, lerp(f.p0[1], f.p1[1], u * .8) + ny / l * o); X.stroke(); } }
  drawPieces(X, b, { motion, size: 1.06, shadow: 0, each: (id, o) => { if (id === KING && b > LAST.b) { const q = outC((b - LAST.b - .3) / .6); o.rot = q * 1.5; } else if (id === KING && m?.rays) o.x += (two % 2 - .5) * .05; } });
  if (b < LAST.b) { const k = sq(king); if (!(f?.id === KING)) { X.save(); X.translate(...k); X.scale(1.06, 1.06); face(X, keyOf(KING, b), m?.rays ? 'scared' : 'smug', { t, ink: KING[0] === 'w' ? '#000' : '#fff' }); X.restore(); } }
  // the hit: an ink burst with a sound word
  if (m && mine(m)) { const e = (b - m.b) * B; if (e < .5) { screen(); const [x, y] = [W / 2, H / 2]; speed(x, y, 300 + e * 900, 90, two + 9, `rgba(0,0,0,${1 - e * 2})`); } if (e < .75 && m !== LAST) { screen(); const s = ['BAM!', 'CRACK!', 'SLAM!', 'KRAK!'][(m.ply >> 1) % 4], left = (m.ply >> 1) % 2; shout(s, left ? 300 : 780, left ? 420 : 1480, 200, left ? -.16 : .13, back(e / .15) * (1 - ss(.55, .75, e)), RED); } }
  PLY.forEach((q) => mine(q) && cutIn(q, b, t)); screen();
  if (b < T.title) { const k = 1 - inQ((b - T.title + .5) / .5), d = b; X.save(); X.globalAlpha = clamp(k * 2); X.fillStyle = '#000'; X.beginPath(); X.moveTo(0, 620); X.lineTo(W, 500); X.lineTo(W, 1330); X.lineTo(0, 1450); X.fill(); X.save(); X.clip(); speed(W / 2, 960, 330, 90, two, 'rgba(255,255,255,.9)'); X.restore(); shout(TX.top, W / 2, 830, 210, -.07, back(d / .5)); shout(TX.main, W / 2, 1085, 300, -.07, back((d - .5) / .5), RED); X.restore(); }
  if (b > LAST.b + 1) { const d = b - LAST.b - 1; X.save(); X.translate(W / 2, 1500); X.rotate(-.06); const k = outQ(d / .5); X.scale(k, 1); X.fillStyle = '#000'; X.fillRect(-700, -150, 1400, 300); X.fillStyle = RED; X.fillRect(-700, -150, 1400, 16); X.fillRect(-700, 134, 1400, 16); X.restore(); shout('CHECKMATE!', W / 2, 1505, 250, -.06, back((d - .2) / .5)); }
  handle(H - 110, { fill: '#000' }); X.fillStyle = `rgba(255,255,255,${fl > .8 ? 1 : 0})`; X.fillRect(0, 0, W, H); X.strokeStyle = '#000'; X.lineWidth = 26; X.strokeRect(0, 0, W, H);
  if (fl > .55 && fl <= .8) { X.globalCompositeOperation = 'difference'; X.fillStyle = '#fff'; X.fillRect(0, 0, W, H); X.globalCompositeOperation = 'source-over'; }
  return { ...POST, bloom: 0, grade: 0, fc: hex(RED), zoom: fl * .04 };
}
