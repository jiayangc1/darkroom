// What every format shares: the timeline, the pieces and where they are at any moment, a camera, and drawing helpers.
// World units are board squares (0..8). A format exports draw(t), which paints `scene` (and light into `glow`) and returns settings for post.js.
import { makeSprites, flatSprites, ORIGIN, UNIT, path } from '../pieces.js';

export const E = await (await fetch(new URL('../../job/edit.json', import.meta.url))).json();
export const { T, B } = E;
export const FPS = 60, W = 1080, H = 1920, END = T.end, TAU = Math.PI * 2;
export const MV = E.moves, TX = E.text, HERO = E.hero, KING = E.villain;
export const scene = new OffscreenCanvas(W, H), glow = new OffscreenCanvas(W / 2, H / 2);
export const X = scene.getContext('2d', { alpha: false }), G = glow.getContext('2d', { alpha: false });

// ---------- maths ----------
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const outC = (t) => 1 - (1 - clamp(t)) ** 3, outQ = (t) => 1 - (1 - clamp(t)) ** 5, inQ = (t) => clamp(t) ** 3;
export const back = (t) => { t = clamp(t) - 1; return Math.max(0, 1 + 2.7 * t ** 3 + 1.7 * t ** 2); };
export const ring = (t, f = 4, d = 7) => (t <= 0 ? 0 : Math.exp(-d * t) * Math.sin(f * TAU * t));
export const rng = (s) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const rgba = (c, a = 1) => { const v = typeof c === 'string' ? hex(c) : c; return `rgba(${v[0] | 0},${v[1] | 0},${v[2] | 0},${a})`; };
export const mix = (a, b, t) => { const p = typeof a === 'string' ? hex(a) : a, q = typeof b === 'string' ? hex(b) : b; return p.map((v, i) => lerp(v, q[i], t)); };
export const beatPulse = (b, k = 5) => Math.exp(-k * (b - Math.floor(b)));
/** One of the format's looks, fixed for this video. */
export const pick = (list) => list[E.look % list.length];

// ---------- the game ----------
export const sq = (s) => { const x = s.charCodeAt(0) - 96.5, y = 8.5 - +s[1]; return E.flip ? [8 - x, 8 - y] : [x, y]; };
const byId = {}, capAt = {};
{
  const at = { ...E.start };
  for (const id in at) byId[id] = [];
  for (const m of MV) { m.from = at[m.id]; at[m.id] = m.to; m.p0 = sq(m.from); m.p1 = sq(m.to); m.t = m.b * B; m.b0 = m.b - m.d; byId[m.id].push(m); if (m.cap) capAt[m.cap] = m; }
}
export const PLY = MV.filter((m) => !m.rook); // castling adds a rook move that is not a ply of its own
export const LAST = PLY.at(-1), mine = (m) => m.side === 'A';
export const lastMove = (b) => PLY.findLast((m) => b >= m.b) || null;
export const nextMove = (b) => PLY.find((m) => m.b > b) || null;
export const flying = (b) => PLY.find((m) => b >= m.b0 && b < m.b) || null;
export const takenBy = (id) => capAt[id];
export const keyOf = (id, b) => { let k = id.slice(0, 2); for (const m of byId[id]) if (m.promo && b >= m.b) k = m.promo; return k; };
export const squareOf = (id, b) => byId[id].findLast((m) => b >= m.b)?.to ?? E.start[id];
export const alive = (b) => Object.keys(E.start).filter((id) => !(capAt[id] && b >= capAt[id].b));
const io = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
/** Where a piece is. `hop` is how high it jumps, `squash` how much it gives when it lands. */
export function pose(id, b, { hop = .35, squash = .25, spin = 0, ease = io } = {}) {
  const o = { x: 0, y: 0, lift: 0, sx: 1, sy: 1, rot: 0, s: 1, fly: 0, id };
  let p = sq(E.start[id]);
  for (const m of byId[id]) {
    if (b < m.b0) break;
    if (b < m.b) {
      const raw = (b - m.b0) / m.d, u = ease(raw), h = Math.sin(Math.PI * u), dir = Math.sign(m.p1[0] - m.p0[0]) || 1;
      p = [lerp(m.p0[0], m.p1[0], u), lerp(m.p0[1], m.p1[1], u)];
      o.fly = 1; o.lift = h * hop; o.s = 1 + h * hop * .5; o.rot = dir * (spin ? TAU * u * spin : .25 * hop * Math.sin(TAU * u));
    } else {
      p = m.p1; const d = (b - m.b) * B;
      if (d < 1 && squash) { const r = Math.exp(-7 * d) * Math.cos(d * 20); o.sy -= squash * r; o.sx += squash * .7 * r; }
    }
  }
  [o.x, o.y] = p;
  return o;
}

// ---------- pieces ----------
const SETS = {
  cartoon: () => makeSprites(),
  classic: () => flatSprites({ w: { fill: '#ffffff', line: '#1a1a1a' }, b: { fill: '#1d1c1b', line: '#0a0a0a', inner: '#f4f4f4' } }),
  slate: () => flatSprites({ w: { fill: '#ffffff', to: '#e4e4e6', line: '#2a2a2c' }, b: { fill: '#5a5855', to: '#3d3b39', line: '#232120', inner: '#242221' } }),
  ink: () => flatSprites({ w: { fill: '#ffffff', line: '#000000', width: 6 }, b: { fill: '#0b0b0b', line: '#000000', inner: '#ffffff', halo: '#ffffff', width: 6 } }),
  moon: () => flatSprites({ w: { fill: '#f2f6ff', to: '#aebbd6', line: '#10131c', width: 4 }, b: { fill: '#5c4a4e', to: '#33282c', line: '#0c090a', inner: '#150f11', width: 4 } }),
  candy: () => flatSprites({ w: { fill: '#ffffff', line: '#3b3a45', width: 5 }, b: { fill: '#3e3c49', line: '#1f1d27', inner: '#8b889b', width: 5 } }),
};
export let SPR = null;
export const ready = async (set, fonts) => { SPR = SETS[set](); await Promise.all(fonts.map((f) => document.fonts.load(`100px ${f}`))); };
/** Draw a piece standing at (0,0) = the middle of its square, one square tall. The caller has already moved the canvas there. */
export const stand = (c, key, size = 1) => { const k = size / 100; c.drawImage(SPR[key], (-ORIGIN.x - 50) * k, (-ORIGIN.y - 50) * k, UNIT * k, UNIT * k); };
export function drawPiece(c, key, o, { size = 1, alpha = 1, shadow = .35 } = {}) {
  c.save(); c.globalAlpha *= alpha;
  if (shadow) { c.save(); c.translate(o.x + o.lift * .3, o.y + .4 + o.lift * .15); c.scale(.36 * o.sx * o.s, .1 * o.s); const g = c.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, `rgba(0,0,0,${shadow / (1 + o.lift)})`); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 1, 0, TAU); c.fill(); c.restore(); }
  c.translate(o.x, o.y + .42 - o.lift); c.scale(o.s, o.s); c.translate(0, -.42); c.rotate(o.rot); c.translate(0, .42); c.scale(o.sx, o.sy); c.translate(0, -.42);
  stand(c, key, size); c.restore();
}
/** All pieces in drawing order, moving ones on top. `each(id, pose)` can change or skip (return false) a piece. */
export function drawPieces(c, b, { motion, each, size, shadow } = {}) {
  const P = alive(b).map((id) => pose(id, b, motion)).sort((i, j) => i.fly - j.fly || i.y - j.y);
  for (const o of P) { const r = each?.(o.id, o); if (r !== false) drawPiece(c, keyOf(o.id, b), o, { size, shadow, alpha: o.alpha ?? 1 }); }
  return P;
}
// Eye line of each piece in its 100-unit box: x, y, scale.
const FACE = { k: [50, 43, 1], q: [50, 51, .8], r: [50, 52, .72], b: [50, 42, .66], n: [39, 32, .62], p: [50, 35, .58] };
/** Eyes and mouth over a piece that was drawn with the same transform. Moods: calm, smug, scared, angry, dead, love, cool. */
export function face(c, key, mood, { t = 0, look = [0, 0], size = 1, ink = key[0] === 'w' ? '#1b1c22' : '#f4f3f8' } = {}) {
  const [fx, fy, fs] = FACE[key[1]], k = size / 100, side = key[1] === 'n'; c.save(); c.scale(k, k); c.translate(fx - 50, fy - 50); c.scale(fs, fs); c.lineCap = c.lineJoin = 'round';
  for (const s of side ? [0] : [-1, 1]) {
    const x = s * 13; c.strokeStyle = ink; c.lineWidth = 3.4; c.beginPath();
    if (mood === 'dead') { c.moveTo(x - 5, -5); c.lineTo(x + 5, 5); c.moveTo(x + 5, -5); c.lineTo(x - 5, 5); c.stroke(); continue; }
    if (mood === 'love') { c.save(); c.translate(x, 1); c.scale(side ? 1.9 : 1.1, side ? 1.9 : 1.1); c.fillStyle = '#ff2f7a'; c.strokeStyle = '#fff'; c.lineWidth = 1.4; const h = path('M0 9 C-14 -1 -9 -10 -4 -9 C-1.5 -8.5 0 -6 0 -5 C0 -6 1.5 -8.5 4 -9 C9 -10 14 -1 0 9 Z'); c.fill(h); c.stroke(h); c.restore(); continue; }
    if (mood === 'cool') continue;
    const ry = mood === 'scared' ? 10 : mood === 'smug' ? 5 : 8, rx = mood === 'scared' ? 8.6 : 7.4; c.fillStyle = '#fff'; c.strokeStyle = '#08070b'; c.lineWidth = 2;
    c.beginPath(); if (mood === 'smug') { c.ellipse(x, 0, rx, 6.4, 0, 0, Math.PI); c.closePath(); } else c.ellipse(x, 0, rx, ry, 0, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = mood === 'angry' ? '#e01919' : '#08070b'; c.beginPath(); c.arc(x + look[0] * 3, look[1] * 4 + (mood === 'smug' ? 2 : 0), mood === 'scared' ? 2.4 : 3.6, 0, TAU); c.fill();
    c.strokeStyle = ink; c.lineWidth = 3.2; c.beginPath(); const q = s || 1;
    if (mood === 'angry') { c.moveTo(x - q * 9, -15 + (q > 0 ? 9 : 9)); c.lineTo(x + q * 8, -16); if (q < 0 || side) { c.beginPath(); c.moveTo(x - 9, -15); c.lineTo(x + 8, -6); } else { c.beginPath(); c.moveTo(x + 9, -15); c.lineTo(x - 8, -6); } }
    else if (mood === 'scared') { c.moveTo(x - q * 7, -16); c.lineTo(x + q * 6, -12); } else { c.moveTo(x - 7, -11); c.lineTo(x + 7, -11 - (mood === 'smug' && q > 0 ? 3 : 0)); }
    c.stroke();
  }
  if (mood === 'cool') { const g = path('M-29 -7 H29 L27 4 Q24 11 15 11 Q6 11 3.5 1 Q0 -2 -3.5 1 Q-6 11 -15 11 Q-24 11 -27 4 Z'); c.fillStyle = '#07080a'; c.strokeStyle = '#fff'; c.lineWidth = 1.6; if (side) c.rotate(-.28); c.fill(g); c.stroke(g); c.save(); c.clip(g); c.fillStyle = 'rgba(255,255,255,.55)'; c.transform(1, 0, -.5, 1, 0, 0); c.fillRect(-18, -12, 6, 26); c.fillRect(10, -12, 6, 26); c.restore(); }
  if (!side) {
    c.strokeStyle = ink; c.lineWidth = 3; c.beginPath();
    if (mood === 'scared') { const q = Math.sin(t * 40); c.moveTo(-8, 17 + q); c.quadraticCurveTo(-4, 12 - q, 0, 16.5); c.quadraticCurveTo(4, 20 + q, 8, 16 - q); }
    else if (mood === 'dead') { c.moveTo(-6, 17); c.lineTo(6, 17); } else if (mood === 'angry') { c.moveTo(-8, 18); c.quadraticCurveTo(0, 12, 8, 18); } else { c.moveTo(-7, 14); c.quadraticCurveTo(3, 20, 9, 11); }
    c.stroke();
  }
  c.restore();
}

// ---------- camera ----------
/** Springs through keys [beat, x, y, zoom px per square, tilt in degrees, stiffness] and gives the view at any time. */
export function makeCam(keys) {
  const SIM = 240, out = []; keys = keys.slice().sort((a, b) => a[0] - b[0]);
  const s = [keys[0][1], keys[0][2], Math.log(keys[0][3]), keys[0][4]], v = [0, 0, 0, 0]; let n = 0;
  for (let i = 0; i <= (END * B + 1) * SIM; i++) {
    while (n + 1 < keys.length && keys[n + 1][0] <= i / SIM / B) n++;
    const k = keys[n], tg = [k[1], k[2], Math.log(k[3]), k[4]], w = k[5] * 1.9;
    for (let j = 0; j < 4; j++) { v[j] += (w * w * (tg[j] - s[j]) - 2 * w * .92 * v[j]) / SIM; s[j] += v[j] / SIM; }
    out.push(s.slice());
  }
  return (t) => { const i = clamp(t * SIM, 0, out.length - 2), f = i - (i | 0), a = out[i | 0].map((q, j) => lerp(q, out[(i | 0) + 1][j], f)); return { x: a[0], y: a[1], z: Math.exp(a[2]), r: a[3] * Math.PI / 180, cy: .5 }; };
}
/** Camera keys that frame a set of squares. */
export const frame = (P, { pad = 2.2, lo = 150, hi = 300 } = {}) => { const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, clamp(Math.min(W / (Math.max(...xs) - Math.min(...xs) + pad), 1500 / (Math.max(...ys) - Math.min(...ys) + pad)), lo, hi)]; };
export const shake = (V, t, list = PLY, k = 1) => { for (const m of list) { const p = (m.big ?? .4) * k, d = t - m.t; if (d > 0 && d < 1) { V.z *= 1 + .05 * p * Math.exp(-8 * d); V.x += ring(d, 9, 9) * .05 * p; V.y += ring(d + .02, 11, 9) * .06 * p; V.r += ring(d, 6, 8) * .018 * p; } } return V; };
export const world = (V) => { for (const [c, k] of [[X, 1], [G, .5]]) { c.setTransform(k, 0, 0, k, 0, 0); c.translate(W / 2, H * V.cy); c.rotate(V.r); c.scale(V.z, V.z); c.translate(-V.x, -V.y); } };
export const screen = () => { X.setTransform(1, 0, 0, 1, 0, 0); G.setTransform(.5, 0, 0, .5, 0, 0); };
export const toScreen = (V, x, y) => { const dx = (x - V.x) * V.z, dy = (y - V.y) * V.z, c = Math.cos(V.r), s = Math.sin(V.r); return [W / 2 + dx * c - dy * s, H * V.cy + dx * s + dy * c]; };
/** Start a frame: clear both canvases. */
export const wipe = (bg) => { for (const c of [X, G]) { c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.filter = 'none'; c.shadowBlur = 0; } screen(); X.fillStyle = bg; X.fillRect(0, 0, W, H); G.fillStyle = '#000'; G.fillRect(0, 0, W, H); G.globalCompositeOperation = 'lighter'; };

// ---------- board ----------
export const grid = (l, d, { edge, coords } = {}) => {
  if (edge) { X.shadowColor = 'rgba(0,0,0,.6)'; X.shadowBlur = 60; X.fillStyle = edge; X.fillRect(-.06, -.06, 8.12, 8.12); X.shadowBlur = 0; }
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { X.fillStyle = typeof ((x + y) % 2 ? d : l) === 'string' ? ((x + y) % 2 ? d : l) : rgba((x + y) % 2 ? d : l); X.fillRect(x - .003, y - .003, 1.006, 1.006); }
  if (coords) { const o = { font: 'Figtree', weight: '700' }; for (let i = 0; i < 8; i++) { text(X, E.flip ? 'hgfedcba'[i] : 'abcdefgh'[i], i + .9, 7.87, .2, { ...o, fill: i % 2 ? d : l }); text(X, String(E.flip ? i + 1 : 8 - i), .1, i + .14, .2, { ...o, fill: i % 2 ? l : d }); } }
};
export const fillSq = (s, c, a = 1, g = 0) => { if (a <= 0) return; const [x, y] = Array.isArray(s) ? s : sq(s); X.fillStyle = rgba(c, a); X.fillRect(x - .5, y - .5, 1, 1); if (g) { G.fillStyle = rgba(c, a * g * .3); G.fillRect(x - .5, y - .5, 1, 1); } };
/** An arrow along squares (two, or three for a knight), grown to `k`. Width in squares. */
export function arrow(pts, k, { color = '#ffaa18', w = .17, alpha = .9, light = 0, gap = .3 } = {}) {
  const P = pts.map((p) => (Array.isArray(p) ? p : sq(p))), seg = P.slice(1).map((p, i) => Math.hypot(p[0] - P[i][0], p[1] - P[i][1])), total = seg.reduce((a, b) => a + b, 0) - .28, end = lerp(gap, total, outC(k)); if (k <= 0) return;
  const at = (s) => { let r = s; for (let i = 0; i < seg.length; i++) { if (r <= seg[i] || i === seg.length - 1) { const f = r / seg[i]; return [lerp(P[i][0], P[i + 1][0], f), lerp(P[i][1], P[i + 1][1], f)]; } r -= seg[i]; } };
  const Q = [at(gap)]; let acc = 0; const neck = Math.max(gap, end - w * 1.9); for (let i = 0; i < seg.length - 1; i++) { acc += seg[i]; if (acc < neck) Q.push(P[i + 1]); } const e = at(neck), tip = at(end), L = Math.hypot(tip[0] - e[0], tip[1] - e[1]) || 1, nx = (tip[0] - e[0]) / L, ny = (tip[1] - e[1]) / L; Q.push(e);
  for (const [c, a] of light ? [[X, alpha], [G, light]] : [[X, alpha]]) { c.globalAlpha = a; c.strokeStyle = c.fillStyle = color; c.lineWidth = w; c.lineCap = 'butt'; c.lineJoin = 'miter'; c.beginPath(); Q.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...p)); c.stroke(); c.beginPath(); c.moveTo(tip[0], tip[1]); c.lineTo(e[0] - ny * w * 1.35, e[1] + nx * w * 1.35); c.lineTo(e[0] + ny * w * 1.35, e[1] - nx * w * 1.35); c.fill(); c.globalAlpha = 1; }
}
export const CLS = { brilliant: ['#1baca6', '!!'], great: ['#5c8bb0', '!'], best: ['#81b64c', 'star'], excellent: ['#81b64c', 'thumb'], good: ['#95b776', 'tick'], book: ['#c9a06a', 'book'], forced: ['#97af8b', 'arrow'], inaccuracy: ['#f0b93a', '?!'], mistake: ['#ff8a3c', '?'], blunder: ['#f2383f', '??'], mate: ['#e0342c', '#'] };
/** The round move-rating badge. (x, y) and r are in the canvas's current units. */
export function badge(c, cls, x, y, r) {
  const [col, sign] = CLS[cls]; if (r <= 0) return; c.save(); c.translate(x, y); c.scale(r / 10, r / 10); c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.arc(0, .9, 10, 0, TAU); c.fill(); c.fillStyle = col; c.beginPath(); c.arc(0, 0, 10, 0, TAU); c.fill(); c.fillStyle = c.strokeStyle = '#fff'; c.lineWidth = 2.2; c.lineCap = c.lineJoin = 'round';
  if (sign === 'star') { c.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? 2.7 : 6.4; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.fill(); }
  else if (sign === 'tick') { c.beginPath(); c.moveTo(-4.5, .5); c.lineTo(-1.2, 3.8); c.lineTo(4.8, -3.4); c.stroke(); }
  else if (sign === 'arrow') { c.beginPath(); c.moveTo(-5, 0); c.lineTo(4.4, 0); c.moveTo(.8, -3.8); c.lineTo(4.8, 0); c.lineTo(.8, 3.8); c.stroke(); }
  else if (sign === 'thumb') { c.fill(path('M-5.5 -.6 H-2.9 V5 H-5.5 Z M-2 -.6 L.6 -5.6 Q2.4 -5.4 2 -3 L1.6 -1.2 H4.8 Q6 -1 5.6 .4 L4.5 4 Q4.2 5 3 5 H-2 Z')); }
  else if (sign === 'book') { c.fill(path('M-.5 -3.6 Q-3 -5 -6 -4.2 V4 Q-3 3.2 -.5 4.6 Z M.5 -3.6 Q3 -5 6 -4.2 V4 Q3 3.2 .5 4.6 Z')); }
  else { c.font = `${sign.length > 1 ? 11.5 : 13}px Archivo`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(sign, 0, .9); }
  c.restore();
}

// ---------- text and light ----------
/** One line of text that shrinks to fit `max`. Returns its drawn width. Board-sized text is scaled up first: browsers can't set type below a few pixels. */
export function text(c, s, x, y, size, { font = 'Anton', fill = '#fff', stroke, sw = 0, align = 'center', max = W - 120, ls = 0, weight = '', alpha = 1, shadow, blur = 20 } = {}) {
  if (!s || alpha <= 0) return 0; if (size < 8) { c.save(); c.scale(.01, .01); const w = text(c, s, x * 100, y * 100, size * 100, { font, fill, stroke, sw, align, max: max * 100, ls, weight, alpha }); c.restore(); return w / 100; } c.save(); c.globalAlpha *= alpha; c.textAlign = align; c.textBaseline = 'middle'; c.lineJoin = 'round'; const set = (z) => { c.font = `${weight} ${z}px ${font}, "Apple Color Emoji", "Noto Color Emoji"`; c.letterSpacing = `${ls * z}px`; }; set(size);
  let w = c.measureText(s).width; if (w > max) { size *= max / w; set(size); w = max; }
  if (shadow) { c.shadowColor = shadow; c.shadowBlur = blur; }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = sw * size; c.strokeText(s, x, y); } c.fillStyle = fill; c.fillText(s, x, y); c.restore(); return w;
}
/** Break words over lines no longer than `n` characters. */
export const wrap = (s, n) => s.split(' ').reduce((L, w) => { const l = L.at(-1); if (l && (l + ' ' + w).length <= n) L[L.length - 1] = l + ' ' + w; else L.push(w); return L; }, []);
export const grad = (c, y0, y1, ...stops) => { const g = c.createLinearGradient(0, y0, 0, y1); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; };
export const dot = (c, x, y, r, col, a = 1) => { if (a <= 0 || r <= 0) return; const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rgba(col, a)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r); };
export const vignette = (a, r0 = .35, cy = .5) => { screen(); const g = X.createRadialGradient(W / 2, H * cy, W * r0, W / 2, H * cy, H * .66); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${a})`); X.fillStyle = g; X.fillRect(0, 0, W, H); };
/** Sparks thrown from a point `d` seconds ago, in the canvas's units (`u` = one unit of spread). */
export function sparks(c, x, y, d, seed, { n = 30, u = 1, color = '#fff', life = .9, w = .02, fall = 0 } = {}) {
  if (d < 0 || d > life) return; const r = rng(seed * 97 + 3), k = d / life; c.strokeStyle = color; c.lineCap = 'round';
  for (let i = 0; i < n; i++) { const a = r() * TAU, v = (.5 + r() * 1.9) * u, e = outC(k) * v, l = (1 - k) * .22 * u * (.4 + r()); c.globalAlpha = (1 - k) * (.5 + r() * .5); c.lineWidth = w * u * (.5 + r()); c.beginPath(); c.moveTo(x + Math.cos(a) * e, y + Math.sin(a) * e + fall * u * k * k); c.lineTo(x + Math.cos(a) * (e + l), y + Math.sin(a) * (e + l) + fall * u * k * k); c.stroke(); }
  c.globalAlpha = 1;
}
export const ringAt = (c, x, y, r, w, color, a) => { if (a <= 0 || r <= 0) return; c.strokeStyle = rgba(color, a); c.lineWidth = w; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke(); };
export const round = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
/** Take light back out of the glow layer, for a card that covers the scene (k = how much of it is covered). */
export const dim = (k) => { screen(); G.globalCompositeOperation = 'source-over'; G.fillStyle = `rgba(0,0,0,${k})`; G.fillRect(0, 0, W, H); G.globalCompositeOperation = 'lighter'; };
export const handle = (y, { fill = 'rgba(255,255,255,.55)', size = 30 } = {}) => text(X, TX.handle, W / 2, y, size, { font: 'Figtree', weight: '700', fill });
/** White's share of the eval bar after the last move, eased. */
export const evalAt = (b) => { const share = (m) => (m ? (Math.abs(m.cp) > 9000 ? (m.cp > 0 ? 1 : 0) : .5 + .5 * (2 / (1 + Math.exp(-.0037 * m.cp)) - 1)) : .5); const i = PLY.findLastIndex((m) => b >= m.b), m = PLY[i]; return m ? lerp(share(PLY[i - 1]), share(m), outC((b - m.b) * B / .5)) : .5; };
export const evalText = (m) => (!m ? '0.0' : m.cls === 'mate' ? (m.color === 'w' ? '1-0' : '0-1') : m.m ? `M${Math.abs(m.m)}` : `${m.cp > 0 ? '+' : ''}${(m.cp / 100).toFixed(1)}`);
export const flashes = (t, k = 14, list = PLY.filter((m) => m.big >= 1)) => list.reduce((f, m) => (t >= m.t ? Math.max(f, Math.exp(-k * (t - m.t)) * Math.min(1, m.big)) : f), 0);
export const POST = { ca: 0, zoom: 0, flash: 0, fc: [255, 255, 255], cx: .5, cy: .5, bloom: 1, grade: 1 };
