// A full opening from move 1: hard camera snaps, a rating on every move, a title card, and a dark gold close-up when something is sacrificed.
import { B, E, G, H, HERO, KING, LAST, PLY, POST, T, TX, W, X, arrow, back, badge, beatPulse, clamp, dim, dot, drawPieces, fillSq, flashes, frame, grad, grid, handle, hex, lastMove, lerp, makeCam, mix, outC, outQ, pick, pose, ready, rgba, ringAt, rng, screen, shake, sparks, sq, squareOf, ss, stand, text, TAU, CLS, vignette, wipe, world } from './kit.js';

// light, dark, background, glow behind the title, lettering top and bottom, scene behind the emblem
const LOOK = [['#f4f4f4', '#8d9299', '#1d262e', '#ff7a1a', '#ffe9a8', '#ff7a1a', 'moon'], ['#f2f3f6', '#7f8ea3', '#0d0f14', '#ffc24a', '#fff3cf', '#e0922a', 'window'], ['#f5efe9', '#a58a80', '#1b0c0d', '#ff2b2b', '#ffd9d0', '#ff2b2b', 'moon'], ['#eef4f5', '#7fa0a6', '#071a1e', '#3df0dc', '#e8fffb', '#23c7b4', 'rays'], ['#f3f0f8', '#9286ad', '#140d22', '#b06bff', '#f4e6ff', '#9a4dff', 'rays']];
const [L, D, BG, AC, HI, LO, SCENE] = pick(LOOK), motion = { hop: .3, squash: .3 };
const big = (m) => m.cls === 'brilliant';
const keys = [[0, 4, 4.3, 128, -4, 3], [.6, 4, 4, 140, 1, 2.4]];
PLY.forEach((m, i) => {
  const s = i % 2 ? 1 : -1, near = [m.p0, m.p1], end = PLY[i + 1]?.b0 ?? T.end, aim = [m.p1, ...m.hits.slice(0, 2).map(sq)], loud = big(m) || m.cls === 'mate';
  let [x, y, z] = frame(near, { pad: 3.6, lo: 150, hi: 235 }); keys.push([m.b0 - .15, x, y, z, 1.6 * s, 5]);
  [x, y, z] = frame(aim, { pad: loud ? 1.9 : 3.4, lo: loud ? 190 : 150, hi: loud ? 330 : 250 }); keys.push([m.b, lerp(x, 4, loud ? 0 : .2), lerp(y, 4, loud ? 0 : .2), z, -2.4 * s, 9]);
  if (end - m.b > 1.4) keys.push([m.b + .9, x, y - .05, z * (loud ? 1.12 : .95), 1.2 * s, 1.3]);
});
if (T.card > 0) keys.push([T.card - .2, 4, 3.6, 118, -5, 5], [T.card + 1, 4, 3.4, 124, 3, .8]);
keys.push([LAST.b + 1.6, ...frame([sq(squareOf(KING, 999)), LAST.p1], { pad: 2.6, lo: 160, hi: 300 }), 3, 2]);
const cam = makeCam(keys);
export const init = () => ready('slate', ['Archivo', 'Cinzel', 'Figtree', 'Anton']);
/** 0..1: how far we are into the dark, golden close-up of a sacrifice. */
const dark = (b) => PLY.reduce((k, m, i) => (big(m) || m.cls === 'mate' ? Math.max(k, ss(m.b0, m.b, b) * (1 - ss((PLY[i + 1]?.b0 ?? 999) - .1, (PLY[i + 1]?.b0 ?? 999) + .25, b))) : k), 0);
function emblem(b, k) { // the hero piece in front of a moon, a rose window or a burst of light
  const d = b - T.card, y = 560, r = 250 * back(d / .8), sway = Math.sin(b * .8) * .03; X.save(); X.globalAlpha = k; X.translate(W / 2, y);
  if (SCENE === 'rays') for (let i = 0; i < 18; i++) { X.rotate(TAU / 18); X.fillStyle = rgba(AC, .1 + .1 * (i % 2)); X.beginPath(); X.moveTo(0, 0); X.lineTo(-60, -r * 2.5); X.lineTo(60, -r * 2.5); X.fill(); }
  if (SCENE === 'window') { X.save(); X.rotate(sway * 2); for (const [n, a, q, c] of [[12, r * 1.55, .3, '#7a2f14'], [12, r * 1.2, .34, '#c46a1e'], [8, r * .82, .4, '#1f5b62']]) for (let i = 0; i < n; i++) { X.rotate(TAU / n); X.fillStyle = c; X.strokeStyle = '#120a04'; X.lineWidth = 9; X.beginPath(); X.ellipse(0, -a * .74, a * q * .55, a * .26, 0, 0, TAU); X.fill(); X.stroke(); } X.restore(); }
  const g = X.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, rgba(HI)); g.addColorStop(.7, rgba(AC)); g.addColorStop(1, rgba(mix(AC, '#000000', .35))); X.fillStyle = g; X.beginPath(); X.arc(0, 0, r * (SCENE === 'window' ? .62 : 1), 0, TAU); X.fill();
  if (SCENE === 'moon') { X.fillStyle = 'rgba(0,0,0,.13)'; for (const [x, yy, q] of [[-90, -70, 42], [70, -120, 26], [110, 40, 50], [-60, 110, 30]]) { X.beginPath(); X.arc(x, yy, q, 0, TAU); X.fill(); } const R = rng(8); for (let i = 0; i < 12; i++) { const x = (R() - .5) * 900 + d * 30 * (R() > .5 ? 1 : -1), yy = (R() - .5) * 460 - 60, s = 14 + R() * 22, f = Math.sin(b * 6 + i) * .5; X.fillStyle = '#0a0504'; X.beginPath(); X.moveTo(x, yy); X.quadraticCurveTo(x - s, yy - s * (1 + f), x - s * 2, yy); X.quadraticCurveTo(x - s, yy - s * .3, x, yy + s * .4); X.quadraticCurveTo(x + s, yy - s * .3, x + s * 2, yy); X.quadraticCurveTo(x + s, yy - s * (1 + f), x, yy); X.fill(); } }
  X.rotate(sway); X.scale(back((d - .15) / .7), back((d - .15) / .7)); X.filter = 'brightness(.05)'; stand(X, 'b' + HERO[1], 470); X.filter = 'none'; X.restore(); dot(G, W / 2, y, r * 1.9, AC, .22 * k);
}
function card(b) {
  const k = ss(T.card - .2, T.card + .35, b) * (1 - ss(T.drop2 - .9, T.drop2 - .35, b)); if (k <= 0) return; dim(k); X.globalAlpha = 1; X.fillStyle = rgba(mix(BG, '#000000', .55), .9 * k); X.fillRect(0, 0, W, H); dot(X, W / 2, 620, 900, AC, .3 * k); emblem(b, k);
  const d = b - T.card, words = TX.name.toUpperCase().split(' '), half = words.length > 2 ? Math.ceil(words.length / 2) : 1, rows = words.length === 1 ? words : [words.slice(0, half).join(' '), words.slice(half).join(' ')];
  rows.forEach((w, i) => { const q = outQ((d - .25 - i * .2) / .6), y = 985 + i * 150; X.save(); X.translate(W / 2, y); X.scale(lerp(1.5, 1, q), lerp(1.5, 1, q)); text(X, w, 0, 0, 150, { font: 'Cinzel', weight: '900', alpha: k * q, fill: grad(X, -60, 60, HI, LO), stroke: 'rgba(0,0,0,.75)', sw: .09, max: W - 110 }); X.restore(); });
  text(X, `— ${TX.sub} —`, W / 2, 985 + rows.length * 150 - 24, 40, { font: 'Figtree', weight: '700', ls: .16, fill: HI, alpha: k * ss(.9, 1.5, d) });
}
export function draw(t) {
  const b = t / B, V = shake(cam(t), t, PLY, 1), dk = dark(b), fl = flashes(t), m = lastMove(b); wipe(BG); const g = X.createLinearGradient(0, 0, 0, H); g.addColorStop(0, rgba(mix(BG, '#ffffff', .1))); g.addColorStop(1, rgba(mix(BG, '#000000', .5))); X.fillStyle = g; X.fillRect(0, 0, W, H);
  world(V); const l = mix(mix(L, '#b9ad98', dk * .8), '#ffffff', fl * .3), d = mix(mix(D, '#3b352e', dk), '#ffffff', fl * .1); grid(l, d, { edge: rgba(mix(D, '#000000', .3)) });
  const next = m && PLY[m.ply + 1], out = m ? 1 - ss((next?.b0 ?? 999) - .2, next?.b0 ?? 999, b) : 0, pop = m ? back((b - m.b) * B / .22) : 0;
  if (m) { const c = CLS[m.cls][0]; fillSq(m.from, c, .55 * out); fillSq(m.to, c, .95 * out, big(m) ? .3 : .16); for (const s of m.hits) if (m.cls !== 'book') fillSq(s, '#f0264f', .92 * out * ss(.1, .4, b - m.b), .2); if (m.rays) fillSq(squareOf(KING, b), '#f0264f', m.side === 'A' ? .95 * out : 0, .2); if (m.cls === 'mate') E.net.forEach((s, i) => fillSq(s, '#f0264f', .6 * ss(i * .12 + .4, i * .12 + .7, b - m.b), .1)); }
  if (m?.rays && m.side === 'A') m.rays.forEach((r) => arrow(r, (b - m.b) * B / .3, { color: '#ffb02e', alpha: .9 * out, light: .3 * out }));
  if (dk > 0) { const o = pose((PLY.find((q) => b >= q.b0 && b < q.b) ?? m ?? LAST).id, b); X.fillStyle = (() => { const q = X.createRadialGradient(o.x, o.y, .6, o.x, o.y, 4.4); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(1, `rgba(0,0,0,${.72 * dk})`); return q; })(); X.fillRect(-9, -9, 26, 26); dot(G, o.x, o.y, 1.5, '#ffb84a', .5 * dk); }
  drawPieces(X, b, { motion, size: 1.02, shadow: .4, each: (id, o) => { if (dk && m && id !== m.id && id !== KING) o.alpha = 1 - .25 * dk; if (id === KING && b > LAST.b && LAST.cls === 'mate') o.rot = 1.5 * outC((b - LAST.b - .8) / .7); } });
  if (m && (big(m) || m.cls === 'mate')) { const [x, y] = m.p1, e = (b - m.b) * B, c = big(m) ? '#ffc86b' : '#ff5a4a'; for (const C of [X, G]) { ringAt(C, x, y, .72 + .04 * beatPulse(b), .035, c, out * outC(e / .2)); C.save(); C.translate(x, y); C.rotate(e * .5); C.setLineDash([.06, .07]); ringAt(C, 0, 0, .84, .05, c, out * outC(e / .3)); C.restore(); ringAt(C, x, y, .6 + outQ(e / .7) * 2.4, .05 * (1 - clamp(e / .7)), '#ffffff', 1 - clamp(e / .7)); } sparks(G, x, y, e, m.ply, { u: 1.3, n: 46, color: c }); sparks(X, x, y, e, m.ply, { u: 1.3, n: 30, color: '#fff3d6' }); }
  else if (m?.cap) { sparks(X, ...m.p1, (b - m.b) * B, m.ply, { u: .8, n: 22, color: '#ffffff', life: .6 }); ringAt(X, ...m.p1, .5 + outC((b - m.b) * B / .4) * .7, .03, '#ffffff', .8 * (1 - clamp((b - m.b) * B / .4))); }
  if (m) badge(X, m.cls, m.p1[0] + .43, m.p1[1] - .43, .23 * pop * out);
  vignette(.55 + .25 * dk); card(b); screen(); handle(H - 250);
  if (t < 2 && TX.main) { const k = 1 - ss(1.7, 2, t); text(X, TX.main, W / 2, 330, 92, { font: 'Anton', alpha: k * outC(b / .3), stroke: '#000', sw: .14 }); }
  if (m?.cls === 'mate') text(X, 'CHECKMATE', W / 2, 1560, 170, { font: 'Anton', fill: grad(X, 1480, 1640, HI, LO), stroke: '#000', sw: .1, alpha: outC((b - m.b) / .6) });
  return { ...POST, bloom: .25 + .75 * dk + (b > T.card && b < T.drop2 ? .5 : 0), grade: .5 + .5 * dk, zoom: fl * .1, flash: fl * .09, fc: hex(AC), ca: fl * .006 };
}
