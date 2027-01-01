import { makeSprites, newHeroCanvas, path, ORIGIN, RES, UNIT } from './pieces.js';
// Everything specific to one video comes from the job's edit.json (written by scripts/plan.py).
const E = await (await fetch(new URL('../job/edit.json', import.meta.url))).json(), T = E.T;
export const B = E.B, FPS = 60, DROP = T.drop, BRK = T.brk, DROP2 = T.d2, WAKE = T.wake, MATE = T.mate, OUT = T.out, END = T.end, W = 1080, H = 1920;
const TAU = Math.PI * 2, CY = .48;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const outC = (t) => 1 - (1 - clamp(t)) ** 3, outQ = (t) => 1 - (1 - clamp(t)) ** 5;
const io = (t) => { t = clamp(t); return t * t * t * (t * (6 * t - 15) + 10); };
const spring = (t, f = 2, d = 6) => t <= 0 ? 0 : 1 - Math.exp(-d * t) * Math.cos(f * TAU * t);
const ring = (t, f = 4, d = 7) => t <= 0 ? 0 : Math.exp(-d * t) * Math.sin(f * TAU * t);
const rng = (s) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`, mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const sq = (s) => { const x = s.charCodeAt(0) - 96.5, y = 8.5 - +s[1]; return E.flip ? [8 - x, 8 - y] : [x, y]; };
const WHITE = [255, 255, 255], RED = [255, 52, 40], ORG = [255, 168, 20];
// ---------- bullet time: fast launch, near-freeze, snap onto the beat ----------
const warpTable = (lo) => { const n = 512, a = [0]; for (let i = 0; i < n; i++) { const s = (i + .5) / n; a.push(a[i] + lo + 3.4 * (1 - ss(0, .3, s)) + 4.6 * ss(.84, .97, s)); } return a.map((v) => v / a[n]); };
const WT = warpTable(.26), warp = (t) => { const x = clamp(t) * 512, i = Math.min(511, x | 0); return lerp(WT[i], WT[i + 1], x - i); };
// ---------- the game ----------
const START = E.start, BK = E.villain, WK = E.hero, HT = WK[1], MV = E.moves;
{ const at = { ...START }; for (const m of MV) { m.from = at[m.id]; at[m.id] = m.to; m.p0 = sq(m.from); m.p1 = sq(m.to); m.t = m.b * B; m.b0 = m.b - m.d; } }
const byId = {}, capAt = {}; for (const id in START) byId[id] = MV.filter((m) => m.id === id); for (const m of MV) if (m.cap) capAt[m.cap] = m;
const spriteOf = (id, b) => { let k = id.slice(0, 2); for (const m of byId[id]) if (m.promo && b >= m.b) k = m.promo; return k; };
const BUL = MV.filter((m) => m.st === 'bullet' && m.big), CHECKS = MV.filter((m) => m.rays);
for (const m of CHECKS) m.qk = (MV.find((k) => k.b > m.b)?.b ?? 99) - m.b < 2.5;
for (const m of CHECKS) m.end = m.mate ? MATE + 7.6 : (() => { const r = MV.find((k) => k.b > m.b); return r.b - r.d * .45; })();
// ---------- one colour idea per act ----------
const pal = (l, d, L, D, bg, ac, a2, g, n) => ({ l: hex(l), d: hex(d), L: hex(L), D: hex(D), bg: hex(bg), ac: hex(ac), a2: hex(a2), g, n });
const MONO = pal('#bcbdc4', '#6d6e7a', '#e8e9ee', '#8b8c98', '#08080b', '#e9e4d6', '#c9a877', 0, 0);
const HUSH = pal('#4a4b55', '#26262e', '#8c8d98', '#4b4b56', '#040405', '#cfd4e6', '#7c86a8', 0, .9);
const THEMES = { // act 1, act 2 (dark, strobing), act 2 (lit), mate flash, ribbon icon
  uranium: [pal('#cfe9e4', '#16878a', '#b9fffa', '#38d3da', '#04181b', '#3df0ea', '#3a9bff', .7, .15), pal('#54605a', '#111713', '#e2ffd0', '#58c42f', '#030804', '#8dff2e', '#25e6b0', 1, .8), pal('#d9ecd0', '#2f7d22', '#f0ffe2', '#7be04a', '#041006', '#8dff2e', '#25e6b0', 1, .25), pal('#fff0c2', '#c98d12', '#fffbe0', '#ffd24a', '#170e00', '#ffcf3a', '#8dff2e', .9, .1), 'trefoil'],
  ultraviolet: [pal('#d3dcf7', '#3a55c4', '#d6e6ff', '#6f9bff', '#060b22', '#6aa2ff', '#45e0ff', .7, .15), pal('#57506a', '#130f1c', '#f2dcff', '#a44bff', '#07030d', '#c56bff', '#ff4fc8', 1, .8), pal('#e6d9f5', '#6a2bb5', '#f8ecff', '#b46bff', '#0c0418', '#c56bff', '#ff4fc8', 1, .25), pal('#ffd9ee', '#c42a84', '#fff0f9', '#ff6cc0', '#1c0312', '#ff62c0', '#8a6bff', .9, .1), 'bolt'],
  magma: [pal('#f0dfc4', '#b8741a', '#fff0c8', '#ffb640', '#1a0e02', '#ffb52e', '#ff6a2e', .7, .15), pal('#64514c', '#1a0f0d', '#ffe0cc', '#ff4a1c', '#0b0302', '#ff5a24', '#ffb02e', 1, .8), pal('#f2dccd', '#b02c10', '#fff0e4', '#ff6b38', '#160402', '#ff5a24', '#ffb02e', 1, .25), pal('#fff3c8', '#d69a10', '#fffde6', '#ffdc4e', '#1a1000', '#ffd23a', '#ff5a24', .9, .1), 'flame'],
  ice: [pal('#dfd8f2', '#5d49b0', '#ece4ff', '#9a84ff', '#0c0820', '#9c86ff', '#5fc8ff', .7, .15), pal('#4e5d69', '#0e151b', '#dcf6ff', '#2fb4ea', '#02070b', '#4fd2ff', '#9a8cff', 1, .8), pal('#d6eaf2', '#1f6f9c', '#eefbff', '#5cc8f5', '#03101a', '#4fd2ff', '#9a8cff', 1, .25), pal('#f4fbff', '#6fa6c4', '#ffffff', '#b4e6ff', '#08141c', '#d8f5ff', '#4fd2ff', .9, .1), 'snow'],
  rose: [pal('#dbe4e9', '#4b7590', '#e4f5ff', '#7fb4d6', '#08131a', '#86c8f0', '#c9a0ff', .7, .15), pal('#64505c', '#190e15', '#ffdcea', '#ff3d8b', '#0c0207', '#ff5aa0', '#b46bff', 1, .8), pal('#f4dae6', '#b02362', '#fff0f6', '#ff6fa8', '#18030c', '#ff5aa0', '#b46bff', 1, .25), pal('#fff0c2', '#c98d12', '#fffbe0', '#ffd24a', '#170e00', '#ffcf3a', '#ff5aa0', .9, .1), 'heart'],
  toxicgold: [pal('#d8e6cc', '#4f8a2c', '#e8ffd0', '#8fd44e', '#0a1604', '#a2ec4c', '#35dca0', .7, .15), pal('#625a48', '#18140b', '#fff2cc', '#eaa814', '#0a0701', '#ffc62e', '#ff7a2e', 1, .8), pal('#f2e8cc', '#a87810', '#fffae6', '#ffcf4a', '#150e01', '#ffc62e', '#ff7a2e', 1, .25), pal('#ffd6c8', '#c43a1c', '#fff0ea', '#ff7a4e', '#1c0502', '#ff6a3a', '#ffc62e', .9, .1), 'crown'] };
const [ACT1, NIGHT, LIT, FLASH, ICON] = THEMES[E.theme] ?? THEMES.uranium, ACC = rgba(NIGHT.ac);
const LATE = DROP2 + 8 < WAKE - 1 ? [[DROP2 + 8, LIT, .25]] : [], PK = [[0, MONO, 0], [DROP, ACT1, .04], [BRK, HUSH, 1.3], [DROP2, NIGHT, .04], ...LATE, [WAKE, HUSH, .9], [MATE, FLASH, .03], [MATE + 1.2, NIGHT, .8], [MATE + 7.6, LIT, .6]];
const mp = (a, b, t) => { const o = {}; for (const k in a) o[k] = Array.isArray(a[k]) ? mix(a[k], b[k], t) : lerp(a[k], b[k], t); return o; };
const palette = (b) => { let c = MONO; for (const [k, p, d] of PK) { if (b < k) break; c = mp(c, p, d ? ss(0, d, b - k) : 1); } return c; };
const FL = [...new Set([...MV.map((m) => m.b), OUT, ...Array.from({ length: END }, (_, i) => i * 2)])].filter((b) => b === DROP2 || b === MATE || b === OUT || (b >= DROP && b < BRK) || (b > DROP2 && b < WAKE) || (b > MATE && b < OUT)).sort((x, y) => x - y), flash = (b) => { let f = 0; for (const k of FL) if (b >= k) { const hit = MV.find((m) => m.b === k); f = Math.max(f, (hit ? (hit.big ?? .55) > .7 ? 1 : .6 : .85) * Math.exp(-2.7 * (b - k))); } return f; };
const dusk = (b) => { let k = 0; for (const m of BUL) k = Math.max(k, ss(m.b0 + .12 * m.d, m.b0 + .42 * m.d, b) * (b < m.b ? 1 : 0)); return k; }; // world dims while time is frozen
// ---------- camera ----------
const CK = E.camera; // beat, x, y, zoom, rot, stiffness
const SIM = 480, cam = [];
{ let s = CK[0].slice(1, 5), v = [0, 0, 0, 0]; s[2] = Math.log(s[2]); for (let i = 0; i <= (END * B + 1) * SIM; i++) { const b = i / SIM / B; let k = CK[0]; for (const c of CK) if (c[0] <= b) k = c; const tg = [k[1], k[2], Math.log(k[3]), k[4]], w = k[5] * 1.9; for (let j = 0; j < 4; j++) { v[j] += (w * w * (tg[j] - s[j]) - 2 * w * .96 * v[j]) / SIM; s[j] += v[j] / SIM; } cam.push(s.slice()); } }
function camera(t) {
  const i = clamp(t * SIM, 0, cam.length - 2), f = i - (i | 0), a = cam[i | 0], c = cam[(i | 0) + 1], s = a.map((v, j) => lerp(v, c[j], f));
  let z = Math.exp(s[2]), x = s[0] + Math.sin(t * 1.2) * .03, y = s[1] + Math.cos(t * 1.05) * .03, r = s[3] + Math.sin(t * .85) * .7;
  for (const m of MV) { const p = m.big ?? .3, d = t - m.t; if (p && d > 0 && d < 1.2) { z *= 1 + .05 * p * Math.exp(-7 * d); x += ring(d, 9, 9) * .05 * p; y += ring(d + .02, 11, 9) * .07 * p; r += ring(d, 6, 7) * 1.1 * p; } }
  return { x, y, z, r: r * Math.PI / 180 };
}
// ---------- poses ----------
const isP = (id, t) => id[1] === t, pulse = (b) => Math.exp(-5 * (b % 1));
function pose(id, t) {
  const b = t / B, o = { x: 0, y: 0, lift: 0, sx: 1, sy: 1, rot: 0, bend: 0, s: 1, fly: 0 }; let p = sq(START[id]), act = false; const king = id === BK, boss = id === WK;
  for (const m of byId[id]) {
    const ta = m.b0 - m.a, dx = m.p1[0] - m.p0[0], dy = m.p1[1] - m.p0[1], dir = Math.sign(dx) || (dy < 0 ? 1 : -1), dist = Math.hypot(dx, dy);
    if (b < ta) break;
    if (b < m.b0) { const q = io((b - ta) / (m.b0 - ta) * 1.25), k = m.st === 'hop' ? .2 : .36; o.sy -= k * q; o.sx += k * .62 * q; o.bend -= dir * .22 * q; act = true; }
    else if (b < m.b) {
      act = true; o.fly = 1; const raw = (b - m.b0) / m.d, u = m.st === 'bullet' ? warp(raw) : io(raw), sp = Math.sin(Math.PI * u);
      p = [lerp(m.p0[0], m.p1[0], u), lerp(m.p0[1], m.p1[1], u)];
      const arc = m.st === 'bullet' ? .55 + .12 * dist : m.st === 'snap' ? .3 : .42; o.lift = sp * arc; o.s *= 1 + sp * (m.st === 'bullet' ? .42 : .16);
      if (m.spin) o.rot = dir * TAU * u * (dist > 2.6 || m.b === 8 ? 1 : 1); else o.rot = dir * .34 * Math.sin(TAU * u) * (m.st === 'hop' ? .8 : 1);
      const v = m.st === 'bullet' ? Math.max(0, 1 - ss(.16, .36, raw)) + ss(.86, .97, raw) : sp; o.sy += .22 * v * (1 - .5 * u); o.sx -= .13 * v * (1 - .5 * u); if (!m.spin) o.bend += dir * .22 * v;
    } else { p = m.p1; const d = t - m.t, w = m.mate || boss ? 1.25 : m.big ? 1 : .7; if (d < 1.4) { const r = Math.exp(-6 * d) * Math.cos(d * 2.9 * TAU); o.sy -= .34 * w * r; o.sx += .26 * w * r; o.bend += dir * .25 * w * ring(d + .03, 2.5, 5); } }
  }
  o.x = p[0]; o.y = p[1];
  const ph = (id.charCodeAt(3) * 7 + id.charCodeAt(4) * 3) % 10 / 10;
  if (!act) {
    if (b < DROP || (b > BRK && b < DROP2) || b > OUT + 1) { const q = Math.sin(t * 2.4 + ph * 6); o.sy += q * .015; o.sx -= q * .01; }
    else if (b < WAKE + .6 || b > MATE) { const q = pulse(b); o.sy -= .05 * q; o.sx += .035 * q; o.bend += Math.sin(b * Math.PI + ph * .8) * .05 * Math.min(1, b - DROP); }
  }
  if (king) {
    if (b < 3.4) { o.bend += .09 * Math.sin(b * Math.PI / 2); o.sy += .03 * Math.sin(b * Math.PI); } // smug sway
    const hunted = CHECKS.find((m) => b >= m.b && b < (MV.find((k) => k.b > m.b)?.b ?? 0)), fear = b < MATE ? Math.max(hunted ? ss(hunted.b, hunted.b + .3, b) : 0, ss(MATE - 2, MATE - 1.5, b)) : 0; if (!o.fly) { o.x += Math.sin(t * 78) * .013 * fear; o.sy -= .05 * fear; }
    const d = t - (MATE + .6) * B; if (d > 0) { const q = clamp(d / .42), e = q * q * (1 - .0) + (q >= 1 ? -.11 * Math.abs(ring(d - .42, 2.4, 6)) : 0); o.rot = 1.52 * e; o.x += .1 * e; o.y += .05 * e; o.bend = 0; }
  }
  if (boss) { const k = b - (MATE - 3.6); if (k > 0 && k < 1.2) { const d = k * B; o.sy += .12 * ring(d, 2.6, 6); } const s = (b - (MATE - 2.98)) * B; if (s > 0 && s < .8) o.sy -= .16 * Math.exp(-7 * s) * Math.cos(s * 18); if (b > OUT + 1) { const n = Math.exp(-4.2 * (b % 1)) * .5; o.sy -= .1 * n; o.sx += .07 * n; o.bend += Math.sin(b * Math.PI) * .05; } }
  const c = capAt[id]; if (c && b > c.b0 && b < c.b) { const k = ss(c.b0, c.b, b); o.x += Math.sin(t * 76 + 1) * .016 * k; o.sy -= .12 * k; o.sx += .07 * k; }
  return o;
}
// ---------- setup ----------
let spr, eq; const frags = {};
export const scene = new OffscreenCanvas(W, H), glow = new OffscreenCanvas(W / 2, H / 2);
const X = scene.getContext('2d', { alpha: false }), G = glow.getContext('2d', { alpha: false }), SP = .01;
export async function init() {
  eq = await (await fetch(new URL('../job/eq.json', import.meta.url))).json(); spr = makeSprites();
  for (const id in capAt) { const r = rng(id.charCodeAt(1) * 99 + id.charCodeAt(3)), N = 7, src = spr[id.slice(0, 2)], pt = []; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) pt.push([(i + (i % N ? (r() - .5) * .75 : 0)) / N * 100, (j + (j % N ? (r() - .5) * .75 : 0)) / N * 98 - 2]); const fr = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) for (const tr of [[0, 1, N + 1], [1, N + 2, N + 1]]) { const v = tr.map((k) => pt[j * (N + 1) + i + k]), cx = (v[0][0] + v[1][0] + v[2][0]) / 3, cy = (v[0][1] + v[1][1] + v[2][1]) / 3, c = new OffscreenCanvas(120, 120), x = c.getContext('2d'); x.translate(60, 60); x.scale(3, 3); x.beginPath(); v.forEach(([a, q], n) => x[n ? 'lineTo' : 'moveTo'](a - cx, q - cy)); x.closePath(); x.clip(); x.drawImage(src, -ORIGIN.x - cx, -ORIGIN.y - cy, UNIT, UNIT); const d = x.getImageData(54, 54, 12, 12).data; let al = 0; for (let k = 3; k < d.length; k += 4) al += d[k]; if (al < 3000) continue; const a = Math.atan2(cy - 50, cx - 50) + (r() - .5) * .9, sp = 1.4 + r() * 5; fr.push({ c, x: cx - 50, y: cy - 92, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, w: (r() - .5) * 20, z: .8 + r() * .7, d: r() }); } frags[id] = fr; }
  await document.fonts.load('100px Anton'); await document.fonts.load('100px Archivo');
}
const place = (c, o) => { c.translate(o.x, o.y + .42 - o.lift); c.scale(o.s, o.s); c.translate(0, -.42); c.rotate(o.rot); c.translate(0, .42); c.scale(o.sx, o.sy); };
const WARP = newHeroCanvas(), WX = WARP.getContext('2d');
function drawImg(c, img, o) { c.save(); place(c, o); c.scale(SP, SP); const L = -ORIGIN.x - 50, T = -ORIGIN.y - 92; if (Math.abs(o.bend) < .004) c.drawImage(img, L, T, UNIT, UNIT); else { const S = img.width, h = 4; WX.clearRect(0, 0, S, S); for (let y = 0; y < S; y += h) { const k = clamp(-(T + (y + h / 2) / RES) / 92, 0, 1.5); WX.drawImage(img, 0, y, S, h, o.bend * 62 * k * k * RES, y, S, h); } c.drawImage(WARP, L, T, UNIT, UNIT); } c.restore(); }
function shadow(o) { X.save(); X.translate(o.x + o.lift * .3, o.y + .41 + o.lift * .1); X.scale(o.s * .42 * o.sx, o.s * .13); const g = X.createRadialGradient(0, 0, 0, 0, 0, 1), a = .46 / (1 + o.lift); g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(.6, `rgba(0,0,0,${a * .7})`); g.addColorStop(1, 'rgba(0,0,0,0)'); X.fillStyle = g; X.beginPath(); X.arc(0, 0, 1, 0, TAU); X.fill(); X.restore(); }
const circ = (c, x, y, r) => { c.beginPath(); c.arc(x, y, Math.max(0, r), 0, TAU); };
function dot(c, x, y, r, col, a) { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rgba(col, a)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r); }
const star = (c, x, y, r) => { c.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, q = i % 2 ? r * .2 : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.fill(); };
function trefoil(c, x, y, r, a) { c.save(); c.translate(x, y); c.rotate(a); circ(c, 0, 0, r * .2); c.fill(); for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(0, 0, r, i * TAU / 3 - .52, i * TAU / 3 + .52); c.arc(0, 0, r * .34, i * TAU / 3 + .52, i * TAU / 3 - .52, true); c.fill(); } c.restore(); }
function icon(c, x, y, r, t, i) {
  if (ICON === 'trefoil') return trefoil(c, x, y, r, t * 1.2 * (i % 2 ? 1 : -1) + i);
  c.save(); c.translate(x, y); c.rotate(ICON === 'snow' ? t * .8 + i : Math.sin(t * 2 + i) * .3); c.scale(r / 10, r / 10);
  if (ICON === 'snow') { c.strokeStyle = c.fillStyle; c.lineWidth = 2; for (let k = 0; k < 6; k++) { c.rotate(TAU / 6); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -10); c.moveTo(-3, -9); c.lineTo(0, -6); c.lineTo(3, -9); c.stroke(); } }
  else c.fill(path({ bolt: 'M3 -11 L-7 2 H-1 L-3 11 L7 -2 H1 Z', flame: 'M0 -12 C7 -4 8 1 6 5 C4 11 -4 11 -6 5 C-7 2 -5 -1 -3 -3 C-2 0 -1 1 1 1 C3 -3 1 -7 0 -12 Z', heart: 'M0 9 C-14 -1 -9 -10 -4 -9 C-1.5 -8.5 0 -6 0 -5 C0 -6 1.5 -8.5 4 -9 C9 -10 14 -1 0 9 Z', crown: 'M-10 7 L-11 -6 L-5 0 L0 -10 L5 0 L11 -6 L10 7 Z' }[ICON]));
  c.restore();
}
const AMB = Array.from({ length: 110 }, (_, i) => { const r = rng(i * 77 + 5); return { x: r(), y: r(), s: r(), p: r() * TAU, v: .3 + r(), k: r() }; });
// ---------- faces ----------
function kingFace(o, t, b) { // the hunted black king
  const ink = BK[0] === 'w' ? '#23242d' : '#f8f7fb'; X.save(); place(X, o); X.scale(SP, SP); X.transform(1, 0, -o.bend * .42, 1, 0, 0);
  const smug = 1 - ss(5.2, 5.6, b), dead = b > MATE + .6, scared = Math.max(ss(5.4, 5.9, b) * .6, ss(DROP - .1, DROP, b)), y = -50; X.lineCap = 'round';
  for (const s of [-1, 1]) { const x = s * 13; if (dead) { X.strokeStyle = ink; X.lineWidth = 3.4; X.beginPath(); X.moveTo(x - 4.5, y - 4.5); X.lineTo(x + 4.5, y + 4.5); X.moveTo(x + 4.5, y - 4.5); X.lineTo(x - 4.5, y + 4.5); X.stroke(); continue; }
    const rx = 7.4 + scared * 1.2, ry = lerp(4.2, 9.4, scared), blink = (b % 3.7) > 3.55 && b < 5 ? .1 : 1; X.fillStyle = '#fff'; X.strokeStyle = '#08070b'; X.lineWidth = 1.8; X.beginPath(); if (smug > .5) { X.ellipse(x, y + 1, rx, 6.4 * blink, 0, 0, Math.PI); X.closePath(); } else X.ellipse(x, y, rx, ry, 0, 0, TAU); X.fill(); X.stroke();
    const hunter = MV.find((m) => m.b >= b - .9 && m.id[0] !== BK[0] && m.big !== 0), h = hunter ? pose(hunter.id, t) : { x: 8, y: 7, lift: 0 }, dx = h.x - o.x, dy = h.y - h.lift - o.y + .1, L = Math.hypot(dx, dy) || 1, k = b > BRK + .2 && b < DROP2 - .8 ? [Math.sin(b * 5.2) * 3.4, .6] : smug > .5 ? [-1.5, 2.2] : [dx / L * 3, dy / L * 4]; X.fillStyle = '#08070b'; circ(X, x + k[0], y + k[1], lerp(3.3, 2.2, ss(DROP - .1, DROP, b))); X.fill();
    X.strokeStyle = ink; X.lineWidth = 2.5; X.beginPath(); if (smug > .5) { X.moveTo(x - 7, y - 6 - (s > 0 ? 3.5 : 0)); X.lineTo(x + 7, y - 6 - (s > 0 ? 3.5 : 0)); } else { X.moveTo(x - s * 7, y - 15); X.lineTo(x + s * 6, y - 11.5); } X.stroke(); }
  X.strokeStyle = ink; X.lineWidth = 2.6; X.beginPath(); if (dead) { X.moveTo(-6, -35); X.lineTo(6, -35); } else if (smug > .5) { X.moveTo(-6, -36); X.quadraticCurveTo(3, -32.5, 8, -38.5); } else { const q = Math.sin(t * 40) * .8; X.moveTo(-8, -34 + q); X.quadraticCurveTo(-4, -38 - q, 0, -34.5); X.quadraticCurveTo(4, -31.5 + q, 8, -35 - q); } X.stroke();
  if (b > DROP && b < MATE) for (let i = 0; i < 2; i++) { const q = (b * .9 + i * .5) % 1, sx = i ? 30 : -31, a = Math.sin(q * Math.PI); X.fillStyle = `rgba(140,215,255,${a})`; X.beginPath(); const yy = -66 + q * 26; X.moveTo(sx, yy - 6); X.quadraticCurveTo(sx + 5, yy + 1, sx, yy + 3.4); X.quadraticCurveTo(sx - 5, yy + 1, sx, yy - 6); X.fill(); }
  X.restore();
}
const FACE = { k: [0, -49, 1], q: [0, -41, .8], r: [0, -40, .72], b: [0, -50, .66], n: [-11, -60, .62], p: [0, -57, .58] }; // x, y, scale of the eye line per piece
function bossFace(o, t, b, P) { // the piece that delivers mate: asleep until its close-up, then shades
  const [fx, fy, fs] = FACE[spriteOf(WK, b)[1]], dark = WK[0] === 'b', ink = dark ? '#f3f2f7' : '#23242d';
  for (const c of [X, G]) { c.save(); place(c, o); c.scale(SP, SP); c.translate(fx + o.bend * 62 * (fy / 92) ** 2, fy); c.scale(fs, fs); c.lineCap = c.lineJoin = 'round'; }
  const wk = MATE - 3.65, e = E.hero_sleeps ? ss(wk, wk + .25, b) : 1, d = (b - wk - .2) / .47, side = HT === 'n';
  if (d < 1) for (const s of side ? [1] : [-1, 1]) { const x = s * 13; if (e < .1) { X.strokeStyle = ink; X.lineWidth = 3; X.beginPath(); X.moveTo(x - 6, 0); X.quadraticCurveTo(x, 4.5, x + 6, 0); X.stroke(); } else { X.fillStyle = dark ? '#fff' : '#16171d'; X.beginPath(); X.ellipse(x, 0, 5.2, 6.4 * e, 0, 0, TAU); X.fill(); X.fillStyle = dark ? '#16171d' : '#fff'; circ(X, x + 1.6, -2.2, 1.9 * e); X.fill(); X.strokeStyle = ink; X.lineWidth = 3; X.beginPath(); X.moveTo(x - 7, -10 + s * 1.5); X.lineTo(x + 7, -10 - s * 1.5); X.stroke(); } }
  if (!side) { X.strokeStyle = ink; X.lineWidth = 2.6; X.beginPath(); if (e < .5) { X.moveTo(-4, 15); X.quadraticCurveTo(0, 16.5, 4, 15); } else { X.moveTo(-7, 14); X.quadraticCurveTo(3, 19.5, 9.5, 11); } X.stroke(); }
  if (d > 0) { const q = d < 1 ? d * d : 1, yy = lerp(-110 / fs, 0, q), rr = d < 1 ? (1 - d) * 2.2 : -.06 * ring((d - 1) * .47 * B, 4, 9), nod = b > OUT + 2.8 ? -3 * Math.exp(-(((b - OUT - 3.3) / .25) ** 2)) : 0;
    for (const c of [X, G]) { c.translate(0, yy + nod); c.rotate(rr + (side ? -.28 : 0)); } const lens = path('M-29 -7 H29 L27 4 Q24 11 15 11 Q6 11 3.5 1 Q0 -2 -3.5 1 Q-6 11 -15 11 Q-24 11 -27 4 Z'); X.fillStyle = '#07080a'; X.strokeStyle = dark ? '#d8d9e2' : '#07080a'; X.lineWidth = 2.5; X.fill(lens); X.stroke(lens);
    X.save(); X.clip(lens); const sw = ((b - MATE + 2.9) / 1.1) % 3.2, gx = lerp(-45, 45, clamp(sw)); X.fillStyle = rgba(P.ac, .95); X.transform(1, 0, -.5, 1, 0, 0); X.fillRect(gx - 5, -12, 8, 26); X.fillRect(gx + 6, -12, 3, 26); X.fillStyle = 'rgba(255,255,255,.22)'; X.fillRect(-26, -5.5, 52, 2.4); X.restore(); G.strokeStyle = rgba(P.ac, .5 + .5 * Math.exp(-3 * Math.max(0, b - MATE + 2.98))); G.lineWidth = 1.6; G.stroke(lens); }
  X.restore(); G.restore();
}
// ---------- frame ----------
export function draw(t) {
  const b = t / B, C = camera(t), P = palette(b), fl = flash(b), dk = dusk(b), night = clamp(P.n + dk * .75), hit = MV.filter((m) => t >= m.t).pop();
  const fx = { ca: dk * .0018, zoom: 0, flash: 0, fc: P.ac, cx: .5, cy: .5 };
  const toS = (x, y) => { const dx = (x - C.x) * C.z, dy = (y - C.y) * C.z, c = Math.cos(C.r), s = Math.sin(C.r); return [W / 2 + dx * c - dy * s, H * CY + dx * s + dy * c]; };
  const world = (c, k) => { c.setTransform(k, 0, 0, k, 0, 0); c.translate(W / 2, H * CY); c.rotate(C.r); c.scale(C.z, C.z); c.translate(-C.x, -C.y); };
  for (const c of [X, G]) { c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; } X.setTransform(1, 0, 0, 1, 0, 0); G.setTransform(.5, 0, 0, .5, 0, 0); G.fillStyle = '#000'; G.fillRect(0, 0, W, H); G.globalCompositeOperation = 'lighter';
  const bg = X.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, rgba(mix(P.bg, P.ac, .05 + .1 * P.g * (1 - dk) + fl * .1 * P.g))); bg.addColorStop(.45, rgba(P.bg)); bg.addColorStop(1, rgba(mix(P.bg, P.ac, .05 * P.g))); X.fillStyle = bg; X.fillRect(0, 0, W, H);
  // stage light: warm spots in the intro, sweeping lasers after the drop
  const beams = (al, n, w, sw) => { for (let i = 0; i < n; i++) { const sx = W * (i + .5) / n, an = sw ? Math.sin(t * (.7 + i * .17) + i * 2.1) * .5 : (i - (n - 1) / 2) * .16 + Math.sin(t * .5 + i) * .03, L = H * 1.1, c = i % 2 ? P.a2 : P.ac, g = G.createLinearGradient(sx, 0, sx + Math.sin(an) * L, L); g.addColorStop(0, rgba(c, al)); g.addColorStop(.8, rgba(c, 0)); G.fillStyle = g; G.beginPath(); G.moveTo(sx - 6, -20); G.lineTo(sx + 6, -20); G.lineTo(sx + Math.sin(an) * L + w, L); G.lineTo(sx + Math.sin(an) * L - w, L); G.fill(); } };
  // board
  world(X, 1); world(G, .5); const litL = mix(P.l, P.L, fl), litD = mix(P.d, P.D, fl * .8);
  X.shadowColor = rgba(mix(P.ac, WHITE, .3), .6); X.shadowBlur = 50; X.fillStyle = rgba(P.d); X.fillRect(0, 0, 8, 8); X.shadowBlur = 0;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { X.fillStyle = rgba(mix((x + y) % 2 ? litD : litL, WHITE, ((x * 7 + y * 13) % 5) * .008)); X.fillRect(x - .002, y - .002, 1.004, 1.004); }
  G.strokeStyle = rgba(mix(P.ac, WHITE, .4), .3 + .35 * P.g); G.lineWidth = .025; G.strokeRect(0, 0, 8, 8);
  const sqf = (s, c, a, g = .35) => { const [x, y] = Array.isArray(s) ? s : sq(s); X.fillStyle = rgba(c, a); X.fillRect(x - .5, y - .5, 1, 1); if (g) { G.fillStyle = rgba(c, a * g); G.fillRect(x - .5, y - .5, 1, 1); } };
  // from/target squares glow while a piece winds up, flies and lands
  for (const m of MV) { const a = ss(m.b0 - m.a, m.b0, b), nx = MV.find((k) => k.b > m.b), o = 1 - ss((nx?.b0 ?? 99) - (nx?.a ?? 0), nx?.b0 ?? 99, b), king = m.st === 'hop', c = king ? [176, 224, 96] : P.ac; if (a <= 0 || o <= 0 || b > OUT) continue; sqf(m.from, c, (king ? .3 : .42) * a * o, king ? 0 : .22); sqf(m.to, c, (king ? .42 : .9) * a * o, king ? .05 : .3); }
  if (b > WAKE + .2 && b < MATE - 2) { const k = ss(WAKE + .2, WAKE + 1, b) * (1 - ss(MATE - 2.7, MATE - 2, b)), w = pose(WK, t); sqf([Math.floor(w.x) + .5, Math.floor(w.y) + .5], WHITE, .62 * k, .12); dot(G, w.x, w.y, 1.5, WHITE, .16 * k); }
  // mate net
  const mate = MV.at(-1); if (b > MATE) [byId[BK].at(-1)?.to ?? START[BK], ...E.net].forEach((s, i) => { const d = i * .15, q = ss(d, d + .2, b - MATE) * (1 - ss(MATE + 7.6, MATE + 8.2, b)); if (i < 7) sqf(s, RED, .92 * q, .16); });
  const ck = CHECKS.find((m) => b >= m.b && b < m.end), Kp = pose(BK, t); if (ck && !ck.mate) sqf([...byId[BK]].reverse().find((m) => b >= m.b)?.to ?? START[BK], RED, .95 * ss(0, .1, b - ck.b), .2);
  // vignette pool
  const flyer = MV.find((m) => b >= m.b0 - m.a && b < m.b && m.st === 'bullet' && m.big) ?? null, fo = flyer ? pose(flyer.id, t) : b < 3.4 || (b > BRK && b < DROP2) ? Kp : b > WAKE && b < MATE - 2 || b > OUT ? pose(WK, t) : hit ? { x: hit.p1[0], y: hit.p1[1] } : Kp;
  const tight = Math.max((1 - ss(3.2, 4.2, b)) * .75, ss(BRK + .1, BRK + 1, b) * (b < DROP2 ? 1 : 0), ss(WAKE, WAKE + .6, b) * (1 - ss(MATE - 2.5, MATE - 2, b)), ss(OUT, OUT + 1.5, b) * .7), R = lerp(7, 2.1, tight), da = lerp(.34 + .3 * dk, .84, tight);
  { const g = X.createRadialGradient(fo.x, fo.y, R * .22, fo.x, fo.y, R); g.addColorStop(0, `rgba(0,0,0,${dk * .28})`); g.addColorStop(1, `rgba(0,0,0,${Math.max(da, dk * .6)})`); X.fillStyle = g; X.fillRect(-9, -9, 26, 26); }
  // glowing attack paths
  if (ck) { const a = 1 - ss(ck.end - .2, ck.end, b); ck.rays.forEach((ray, ri) => { const pts = ray.map(sq), seg = []; let tot = 0; for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); tot += l; } const stop = tot - .4, q = .3 + (stop - .3) * outC((b - ck.b - (ck.qk ? .03 : .12) - ri * .5) / (ck.qk ? .24 : .5)); if (b < ck.b + (ck.qk ? .03 : .12) + ri * .5) return;
      const P2 = []; let u = 0; const at = (s) => { let r = s; for (let i = 0; i < seg.length; i++) { if (r <= seg[i] || i === seg.length - 1) { const f = r / seg[i]; return [lerp(pts[i][0], pts[i + 1][0], f), lerp(pts[i][1], pts[i + 1][1], f), i]; } r -= seg[i]; } }; P2.push(at(.3)); let acc = 0; for (let i = 0; i < seg.length - 1; i++) { acc += seg[i]; if (acc < q - .14) P2.push(pts[i + 1]); } const e = at(Math.max(.3, q - .2)), tip = at(q + .1), ux = tip[0] - e[0], uy = tip[1] - e[1], L = Math.hypot(ux, uy) || 1, nx = ux / L, ny = uy / L; P2.push(e);
      for (const [c, w, al] of [[X, .15, .96], [G, .24, .42]]) { c.globalAlpha = a * al; c.strokeStyle = c.fillStyle = rgba(ORG); c.lineWidth = w; c.lineCap = 'butt'; c.lineJoin = 'miter'; c.beginPath(); P2.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](p[0], p[1])); c.stroke(); c.beginPath(); c.moveTo(e[0] + nx * .32, e[1] + ny * .32); c.lineTo(e[0] - nx * .02 - ny * .23, e[1] - ny * .02 + nx * .23); c.lineTo(e[0] - nx * .02 + ny * .23, e[1] - ny * .02 - nx * .23); c.fill(); c.globalAlpha = 1; } }); }
  // pieces
  const ids = Object.keys(START).filter((id) => !(capAt[id] && b >= capAt[id].b)), PO = Object.fromEntries(ids.map((id) => [id, id === BK ? Kp : pose(id, t)]));
  const live = new Set([BK, hit?.id, flyer?.id, ...(ck?.rays.map((r) => ids.find((id) => Math.hypot(PO[id].x - sq(r[0])[0], PO[id].y - sq(r[0])[1]) < .2)) ?? []), MV.find((m) => m.b > b && m.b0 - m.a < b)?.cap]); if (b > WAKE + .2) { live.add(WK); for (const m of MV) if (m.b === MATE) live.add(m.id); } if (b > WAKE + .2 && b < MATE - 2) live.delete(BK);
  ids.sort((i, j) => PO[i].fly - PO[j].fly || PO[i].y - PO[j].y); for (const id of ids) shadow(PO[id]);
  for (const id of ids) { const o = PO[id], dim = live.has(id) ? 1 : 1 - .58 * night; X.globalAlpha = dim; if (live.has(id) && P.g > .5 && id !== BK) dot(G, o.x, o.y - o.lift - .05, .85 * o.s, P.ac, (.16 + .12 * fl) * (id[0] === 'b' ? .4 : 1)); drawImg(X, spr[spriteOf(id, b)], o); if (id === BK) kingFace(o, t, b); if (id === WK) bossFace(o, t, b, P); X.globalAlpha = 1; }
  // smears + light trails
  for (const m of MV) { if (!m.big || b < m.b0 || t > m.t + .3) continue; const n = 26, span = m.st === 'bullet' ? .42 : .2, fade = t > m.t ? 1 - (t - m.t) / .3 : 1, pts = []; for (let i = 0; i <= n; i++) { const q = pose(m.id, clamp(t - span * i / n, m.b0 * B, m.t - .002)); pts.push([q.x, q.y - q.lift - .02]); } for (let i = 0; i < n; i++) { const k = 1 - i / n; for (const [w, c, a] of [[.42, P.ac, .16], [.15, P.ac, .55], [.05, WHITE, .9]]) { G.strokeStyle = rgba(c, a * k * k * fade); G.lineWidth = w * k; G.beginPath(); G.moveTo(...pts[i]); G.lineTo(...pts[i + 1]); G.stroke(); } }
    const r = rng(m.b * 7 + 1), o = pose(m.id, Math.min(t, m.t - .002)); if (b < m.b) if (m.st !== 'hop') for (let i = 0; i < 44; i++) { const t0 = m.b0 * B + r() * .16, d = t - t0, a = r() * TAU, v = 1.2 + r() * 4.2, k = 4.2; if (d < 0) continue; const e = (1 - Math.exp(-k * d)) / k + d * .05, L = .05 + .1 * Math.exp(-3 * d) + .03, f = .9 - .5 * clamp(d); G.strokeStyle = rgba(r() > .5 ? WHITE : P.ac, f); G.lineWidth = .012 + r() * .014; const sx = lerp(m.p0[0], o.x, .55) + Math.cos(a) * v * e, sy = lerp(m.p0[1], o.y - o.lift, .55) + Math.sin(a) * v * e; G.beginPath(); G.moveTo(sx, sy); G.lineTo(sx + Math.cos(a) * L, sy + Math.sin(a) * L); G.stroke(); } }
  // impacts
  for (const m of MV) { const d = t - m.t, big = m.big ?? .34; if (!big || d < 0 || d > 2.4) continue; const [x, y] = m.p1, r = rng(m.b * 31 + 2), king = m.st === 'hop';
    for (let i = 0; i < 2; i++) { const q = d - i * .08; if (q > 0 && q < .9) { const e = outQ(q / .9); G.strokeStyle = rgba(i ? P.ac : WHITE, (1 - q / .9) ** 1.5 * .8 * Math.min(1, big + .2)); G.lineWidth = .06 * (1 - e) + .008; circ(G, x, y, (.35 + e * (1.2 + i * .45)) * Math.sqrt(big + .2)); G.stroke(); } }
    if (!king || big > .7) { dot(G, x, y, 1.5 * Math.sqrt(big), P.ac, .75 * Math.exp(-9 * d)); dot(G, x, y, .55, WHITE, .7 * Math.exp(-16 * d)); const n = 30 + 40 * big; for (let i = 0; i < n; i++) { const a = r() * TAU, v = (1.5 + r() * 7) * Math.sqrt(big), k = 3.4 + r() * 3, L = .35 + r() * .9, tw = r(), sz = r(); if (d > L) continue; const e = v * (1 - Math.exp(-k * d)) / k, f = 1 - d / L; G.fillStyle = rgba(tw > .5 ? WHITE : P.ac, f); if (sz > .72) star(G, x + Math.cos(a) * e, y + Math.sin(a) * e, .09 * f + .02); else { circ(G, x + Math.cos(a) * e, y + Math.sin(a) * e, .012 + .022 * sz * f); G.fill(); } } }
    if (m.cap) for (const f of frags[m.cap]) { const e = (1 - Math.exp(-3 * d)) / 3, al = 1 - ss(.5 + f.d * .5, 1.3 + f.d * .8, d); if (al <= 0) continue; X.save(); X.globalAlpha = al; X.translate(x + f.x * SP + f.vx * e * .62, y + .42 + f.y * SP + f.vy * e * .62 + .1 * d * d); X.rotate(f.w * e); X.scale(f.z * SP / 3, f.z * SP / 3); X.drawImage(f.c, -60, -60); X.restore(); } }
  // badge with sonar rings + turning square outline
  for (const m of MV) if (m.badge) { const d = (b - m.b - .1) * B, nx = MV.find((k) => k.b > m.b), out = m.mate ? MATE + 7.6 : !m.rays ? m.b + 1.7 : Math.min(m.end + .25, nx ? nx.b + .2 : 99); if (d < 0 || b > out + .25) continue; const s = spring(d * 1.5, 1.8, 6) * (1 - ss(out, out + .25, b)), o = PO[m.id]; if (!o || o.fly) continue; const x = o.x + .42, y = o.y - .4, col = { '!!': [20, 190, 180], '!': [84, 150, 214], '✓': [110, 170, 60], '➜': [110, 170, 60], '#': [224, 44, 44] }[m.badge];
    if (m.rays) { const q = (b - m.b); for (let i = 0; i < 3; i++) { const u = (q * .5 + i / 3) % 1; G.strokeStyle = rgba(WHITE, .6 * (1 - u) * s); G.lineWidth = .018; circ(G, x, y, .2 + u * .62); G.stroke(); } G.save(); G.translate(o.x, o.y); G.rotate(q * .55); G.strokeStyle = rgba(P.ac, .75 * s); G.lineWidth = .022; const z = .62 + .05 * pulse(b); G.strokeRect(-z, -z, 2 * z, 2 * z); G.restore(); }
    X.save(); X.translate(x, y); X.scale(s * .2, s * .2); X.fillStyle = 'rgba(0,0,0,.3)'; circ(X, .08, .12, 1.12); X.fill(); X.fillStyle = '#fff'; circ(X, 0, 0, 1.12); X.fill(); X.fillStyle = rgba(col); circ(X, 0, 0, .97); X.fill(); X.scale(.01, .01); X.fillStyle = X.strokeStyle = '#fff'; if (m.badge === '➜') { X.lineWidth = 24; X.beginPath(); X.moveTo(-52, 0); X.lineTo(14, 0); X.stroke(); X.beginPath(); X.moveTo(58, 0); X.lineTo(4, -42); X.lineTo(4, 42); X.fill(); } else if (m.badge === '✓') { X.lineWidth = 24; X.lineJoin = X.lineCap = 'round'; X.beginPath(); X.moveTo(-42, 2); X.lineTo(-12, 34); X.lineTo(44, -32); X.stroke(); } else { X.font = '128px Archivo'; X.textAlign = 'center'; X.fillText(m.badge, 0, 46); } X.restore(); }
  if (E.hero_sleeps && PO[WK] && b < MATE - 3.8) { const o = PO[WK], on = b > 2.8 ? 1 : 0; for (let i = 0; i < 3; i++) { const q = (b / 3 + i / 3) % 1; X.save(); X.translate(o.x + .3 + q * .26, o.y - .42 - q * .4); X.scale(SP, SP); X.globalAlpha = Math.sin(q * Math.PI) * on * (1 - .6 * night) * (1 - ss(MATE - 4.1, MATE - 3.8, b)); X.font = `${11 + q * 11}px Archivo`; X.lineWidth = 3; X.strokeStyle = 'rgba(10,12,20,.8)'; X.strokeText('Z', 0, 0); X.fillStyle = '#e8ecff'; X.fillText('Z', 0, 0); X.restore(); } }
  // ---------- screen space ----------
  X.setTransform(1, 0, 0, 1, 0, 0); G.setTransform(.5, 0, 0, .5, 0, 0); const calm = 1 - dk * .7;
  beams((.1 + .1 * P.g * (1 + fl)) * (1 - .55 * tight) * calm, P.g > .5 ? 8 : 5, P.g > .5 ? 34 : 90, P.g > .5);
  for (const a of AMB) { const px = (((a.y * 1.3 * W + Math.sin(t * a.v * 1.4 + a.p) * 50) - (C.x - 4) * C.z * (.15 + a.s * .2)) % (W * 1.1) + W * 1.1) % (W * 1.1), py = ((a.x * H - t * (30 + 110 * P.g) * a.v * calm - (C.y - 4) * C.z * (.15 + a.s * .2)) % (H * 1.1) + H * 1.1) % (H * 1.1), tw = .5 + .5 * Math.sin(t * 6 * a.v + a.p); if (a.k < .3) dot(G, px, py, 18 + a.s * 52, a.k < .15 ? P.a2 : P.ac, .1 + .05 * P.g); else if (a.k < .62 && P.g > .3) { G.fillStyle = rgba(WHITE, tw * .8 * P.g); star(G, px, py, 4 + a.s * 10); } else { G.fillStyle = rgba(a.k > .8 ? P.ac : WHITE, .5 * tw); circ(G, px, py, 1.4 + a.s * 2.4); G.fill(); } }
  ribbon(t, b, P, (ss(DROP2 + .3, DROP2 + 3, b) * (1 - ss(WAKE - .1, WAKE + .6, b)) + ss(MATE + .3, MATE + 2, b) * (1 - ss(MATE + 7.6, MATE + 9, b))) * calm, fl);
  for (const m of MV) { const p = m.big ?? .3, d = t - m.t; if (p && d >= 0 && d < .6) { const e = Math.exp(-11 * d) * p; fx.ca = Math.max(fx.ca, e * .008); fx.zoom = Math.max(fx.zoom, e * .05); fx.flash += .22 * Math.min(1.3, p) * Math.exp(-15 * d); const [cx, cy] = toS(...m.p1); fx.cx = cx / W; fx.cy = cy / H; } }
  if (dk > .02 && flyer) { const o = pose(flyer.id, t), [cx, cy] = toS(o.x, o.y - o.lift), r = rng(Math.floor(t * 15) + 9), q = (b - flyer.b0) / flyer.d; for (let i = 0; i < 40; i++) { const a = r() * TAU, r0 = (360 + r() * 420) * lerp(1.15, .8, q), L = 180 + r() * 620, w = .0016 + r() * .003; G.fillStyle = rgba(r() > .7 ? P.ac : WHITE, (.12 + .2 * ss(.6, 1, q)) * dk); G.beginPath(); G.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); G.lineTo(cx + Math.cos(a - w) * (r0 + L), cy + Math.sin(a - w) * (r0 + L)); G.lineTo(cx + Math.cos(a + w) * (r0 + L), cy + Math.sin(a + w) * (r0 + L)); G.fill(); } }
  if (b > MATE) for (let i = 0; i < 15; i++) { const d = t - (MATE + .15 + i * .5) * B; if (d < 0 || d > 1.3) continue; const r = rng(i * 53 + 3), x = W * (i % 2 ? .1 + .25 * r() : .65 + .27 * r()), y = H * (i % 3 === 2 ? .7 + .16 * r() : .06 + .22 * r()), c = [P.ac, P.a2, FLASH.ac, WHITE][i % 4], n = 60; dot(G, x, y, 90, c, .8 * Math.exp(-12 * d)); for (let j = 0; j < n; j++) { const a = j / n * TAU * 4 + r() * .15, v = (j % 4 + 1.4) * 145 * (.9 + r() * .2), e = (q) => v * (1 - Math.exp(-3.6 * q)) / 3.6, a1 = e(d), a0 = e(Math.max(0, d - .06 - .05 * d)), g = 90 * d * d, f = (1 - d / 1.3) ** 1.3 * (d > .6 ? .5 + .5 * Math.sin(t * 50 + j * 3) : 1); G.strokeStyle = rgba(c, f); G.lineWidth = 3.6 * f + .8; G.beginPath(); G.moveTo(x + Math.cos(a) * a0, y + Math.sin(a) * a0 + g); G.lineTo(x + Math.cos(a) * a1, y + Math.sin(a) * a1 + g); G.stroke(); } }
  // LED bars + equalizer
  { const a = P.g * (.45 + .55 * fl) * calm; if (a > .05) { const q = .5 + .5 * Math.sin(b * Math.PI / 2), w = W * (.35 + .5 * pulse(b / 2)); for (const [y, x] of [[0, q * (W - w)], [H - 9, (1 - q) * (W - w)]]) { G.fillStyle = rgba(mix(P.ac, WHITE, .6), a); G.fillRect(x, y, w, 9); } }
    const fr = eq[clamp(Math.round(t * FPS), 0, eq.length - 1)], n = 36, w = W / n; for (let i = 0; i < n; i++) { const k = Math.abs(i - n / 2 + .5) * 2 | 0, h = fr[Math.min(39, k)] * 150 * (.25 + .75 * P.g); G.fillStyle = rgba(P.ac, .3 + .45 * P.g); G.beginPath(); G.roundRect(i * w + 9, H - 34 - h, w - 18, h + 10, 6); G.fill(); } }
  const v = X.createRadialGradient(W / 2, H * CY, H * .3, W / 2, H * .5, H * .66); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.55)'); X.fillStyle = v; X.fillRect(0, 0, W, H);
  hud(b, P); titles(b, P);
  const fade = Math.max(0, ss(END - .7, END - .05, b)); if (fade > 0) { X.fillStyle = `rgba(0,0,0,${fade})`; X.fillRect(0, 0, W, H); G.globalCompositeOperation = 'source-over'; G.fillStyle = `rgba(0,0,0,${fade})`; G.fillRect(0, 0, W, H); }
  return fx;
}
function ribbon(t, b, P, a, fl) { // oscilloscope staff: five lines driven by the track, carrying trefoils
  if (a < .01) return; const fr = eq[clamp(Math.round(t * FPS), 0, eq.length - 1)], N = 90, pt = (u) => { const q = [[-80, .29 * H], [W * .55, .33 * H], [W * 1.12, .43 * H], [W * .98, .66 * H], [W * .45, .7 * H], [-80, .78 * H]], s = clamp(u, 0, .9999) * 5, i = s | 0, f = s - i, g = (k) => q[clamp(k, 0, 5)], h = (p0, p1, p2, p3) => .5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f ** 3); return [0, 1].map((k) => h(g(i - 1)[k], g(i)[k], g(i + 1)[k], g(i + 2)[k])); };
  const pts = []; for (let i = 0; i <= N; i++) { const u = i / N, p = pt(u), q = pt(u + .004), L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, n = [-(q[1] - p[1]) / L, (q[0] - p[0]) / L], w = Math.sin(u * 16 - t * 3.2) * 16 + Math.sin(u * 7 + t * 1.7) * 12; pts.push([p[0] + n[0] * w, p[1] + n[1] * w, n, fr[(i * 7) % 30]]); }
  for (let l = -2; l <= 2; l++) { G.strokeStyle = rgba(mix(P.ac, WHITE, .35), a * (.62 + .38 * fl)); G.lineWidth = 4; G.beginPath(); pts.forEach((p, i) => { if (i > N * a * 1.02) return; const s = l * 15 + (i % 2 ? 1 : -1) * p[3] * 9 * (l === 0 ? 1 : .35), x = p[0] + p[2][0] * s, y = p[1] + p[2][1] * s; G[i ? 'lineTo' : 'moveTo'](x, y); }); G.stroke(); }
  for (let i = 0; i < 8; i++) { const u = (i / 8 + t * .055) % 1; if (u > a) continue; const p = pts[Math.min(N, u * N | 0)], s = ((i * 3) % 5 - 2) * 15; G.fillStyle = rgba(mix(P.ac, WHITE, .6), a * .9 * Math.sin(u * Math.PI)); const x = p[0] + p[2][0] * s, y = p[1] + p[2][1] * s; icon(G, x, y, 25 + 7 * pulse(b), t, i); }
}
function hud(b, P) {
  const a = ss(4, 5, b) * (1 - ss(OUT, OUT + 1, b)); if (a <= 0) return; let ev = '', wb = 0; for (const m of MV) if (b >= m.b) { ev = m.ev; wb = m.b; } const x = 26 - (1 - a) * 90, y = 540, h = 800, f = lerp(.56, 1, io((b - DROP + .1) / 1.2)); X.fillStyle = 'rgba(0,0,0,.7)'; X.beginPath(); X.roundRect(x - 4, y - 4, 48, h + 8, 24); X.fill(); X.save(); X.beginPath(); X.roundRect(x, y, 40, h, 20); X.clip(); X.fillStyle = E.flip ? '#f1f1f4' : '#2b2930'; X.fillRect(x, y, 40, h); X.fillStyle = E.flip ? '#2b2930' : '#f1f1f4'; X.fillRect(x, y + h * (1 - f), 40, h * f); X.restore(); const q = wb ? Math.exp(-5 * (b - wb) * B) : 0; X.save(); X.translate(x + 20, y + h - 26); X.scale(1 + q * .6, 1 + q * .6); X.fillStyle = E.flip ? '#f1f1f4' : '#16151a'; X.font = '23px Archivo'; X.textAlign = 'center'; X.fillText(ev, 0, 0); X.restore();
  // check counter
  let n = 0, nb = 0; for (const m of CHECKS) if (b >= m.b) { n++; nb = m.b; } if (n && b < OUT + .4 && !(b > BRK + .5 && b < DROP2) && !(b > WAKE + .5 && b < MATE)) { const d = (b - nb) * B, s = 1 + .55 * Math.exp(-8 * d) * Math.cos(d * 14), o = 1 - ss(OUT - .4, OUT + .3, b); X.save(); X.globalAlpha = o * (1 - .6 * dusk(b)); X.translate(W / 2, 232); X.scale(s, s); X.textAlign = 'center'; X.lineJoin = 'round'; X.font = '92px Anton'; const fin = b >= MATE, tx = fin ? 'CHECKMATE' : `CHECK ×${n}`; X.strokeStyle = 'rgba(4,6,8,.9)'; X.lineWidth = 16; X.strokeText(tx, 0, 0); X.fillStyle = fin ? rgba(mix(P.ac, WHITE, .1)) : '#fff'; X.fillText(tx, 0, 0); X.restore(); G.save(); G.globalAlpha = o * (.12 + .7 * Math.exp(-4 * d)); G.translate(W / 2, 232); G.scale(s, s); G.textAlign = 'center'; G.font = '92px Anton'; G.fillStyle = rgba(P.ac); G.fillText(tx, 0, 0); G.restore(); }
}
function word(txt, y, size, col, b, t0, t1, P, { stag = .07, font = 'Anton', track = 2, stroke = 18, wave = 0 } = {}) {
  X.font = `${size}px ${font}`; X.textAlign = 'left'; X.lineJoin = 'round'; const ws = [...txt].map((c) => X.measureText(c).width + track); let x = W / 2 - ws.reduce((a, c) => a + c, 0) / 2, o = ss(t1, t1 + .55, b);
  const L = [...txt].map((c, i) => { const d = (b - t0 - i * stag) * B, r = { c, cx: x + ws[i] / 2, w: ws[i], d }; x += ws[i]; return r; }); if (o >= 1) return;
  for (const pass of [0, 1]) L.forEach((l, i) => { if (l.d <= 0) return; const e = spring(l.d * 1.3, 1.5, 6), wv = wave * Math.max(0, Math.sin((b - t0) * Math.PI - i * .5)) ** 6, s = (.4 + .6 * e) * (1 + .1 * wv); X.save(); X.globalAlpha = clamp(l.d * 12) * (1 - o); X.translate(l.cx, y - size * .4 + (1 - e) * 90 - wv * 26 + o * 40); X.rotate((1 - e) * .3 * (i % 2 ? 1 : -1) + wv * .12 * (i % 2 ? 1 : -1)); X.scale(s, s); if (!pass) { X.strokeStyle = 'rgba(5,5,8,.96)'; X.lineWidth = stroke; X.strokeText(l.c, -l.w / 2, size * .4); } else { X.fillStyle = col; X.fillText(l.c, -l.w / 2, size * .4); } X.restore(); });
}
function titles(b, P) {
  const X0 = E.text, fitS = (s, max, k = .5) => Math.min(max, 960 / Math.max(1, s.length) / k); // Anton averages ~.45em per letter
  word(X0.top, 1420, fitS(X0.top, 190), '#ffffff', b, -2, 3.3, P, { wave: 1 }); word(X0.main, 1640, fitS(X0.main, 230), ACC, b, -2, 3.4, P, { stroke: 22, wave: 1 });
  word(X0.sub, 1728, fitS(X0.sub, 37, .74), '#ffffff', b, -1.6, 3.5, P, { stag: .015, font: 'Archivo', stroke: 10 });
  const dbl = CHECKS.find((m) => m.rays.length > 1 && !m.mate && m.end - m.b > 2.4); if (dbl) word('DOUBLE CHECK', 1560, 150, '#ffffff', b, dbl.b + .5, dbl.end - .3, P, { stag: .035, wave: .6 });
  word(X0.brk, 470, fitS(X0.brk, 260), '#ffffff', b, DROP2 - 2, DROP2 - .4, P, { stag: .08 });
  word(X0.mate, 1620, fitS(X0.mate, 176), ACC, b, MATE + .5, MATE + 7.2, P, { stag: .04, stroke: 20, wave: .7 });
  if (X0.handle) { X.font = '34px Archivo'; X.textAlign = 'center'; X.fillStyle = `rgba(255,255,255,${.55 * ss(4, 5, b)})`; X.fillText(X0.handle, W / 2, 130); }
}
