// Deterministic renderer: draw(t) paints the 1920x1080 frame at t seconds from build/timeline.json.
import { makeSprites, UNIT, ORIGIN } from './pieces.js';
const C = { bg: '#5f7da7', bg2: '#6986b0', side: '#3d516c', line: '#566c8b', light: '#b9a37d', dark: '#745a46', gold: '#ffd166', red: '#ffab94', ink: '#ffffff', mute: '#a9bbd3', dim: '#4d6484', deep: '#2b3b52' };
const cv = document.getElementById('c'), x = cv.getContext('2d', { alpha: false }), T = await (await fetch(new URL('../job/timeline.json', import.meta.url))).json();
await document.fonts.load('800 40px Bric'); await document.fonts.load('500 40px Bric'); const S = makeSprites();
const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), out = (v) => 1 - (1 - cl(v)) ** 3, io = (v) => (v = cl(v), v * v * (3 - 2 * v)), back = (v) => (v = cl(v) - 1, 1 + 2.4 * v ** 3 + 1.4 * v * v), lerp = (a, b, k) => a + (b - a) * k;
const B = { x: 116, y: 54, s: 920 }, q = B.s / 8, P = { x: 1096, w: 768 };
const ME = T.side, FL = ME === 'b'; // the side the viewer plays sits at the bottom and is gold
const xy = (s) => { const f = s.charCodeAt(0) - 97, r = 8 - +s[1]; return [B.x + ((FL ? 7 - f : f) + .5) * q, B.y + ((FL ? 7 - r : r) + .5) * q]; };
const fit = (s, sz, W) => { font(sz); const w = x.measureText(s).width; if (w > W) font(sz *= W / w); return sz; };
const font = (sz, w = 800) => { x.font = `${w} ${sz}px Bric`; }, rr = (a, b, w, h, r) => { x.beginPath(); x.roundRect(a, b, w, h, r); };
const col = (c) => (c === 'g' || c === 'w' ? C.gold : C.red), last = (L, t) => { let r = -1; for (let i = 0; i < L.length && L[i].t <= t; i++) r = i; return r; };
const pieces = (fen) => { const m = {}; fen.split(' ')[0].split('/').forEach((r, i) => { let f = 0; for (const ch of r) if (+ch) f += +ch; else m['abcdefgh'[f++] + (8 - i)] = (ch < 'a' ? 'w' : 'b') + ch.toLowerCase(); }); return m; };
for (const b of T.board) b.p = pieces(b.fen);
const sprite = (k, px, py, sc = 1, sy = 1, rot = 0) => { const u = q * .94 * sc / 100; x.save(); x.translate(px, py + 46 * u); x.rotate(rot); x.scale(u, u * sy); x.drawImage(S[k], -50 - ORIGIN.x, -94 - ORIGIN.y, UNIT, UNIT); x.restore(); };
const rnd = (n) => { const s = Math.sin(n * 127.1) * 43758.5; return s - Math.floor(s); };

const mk = (w, h) => { const c = new OffscreenCanvas(w, h); return [c, c.getContext('2d')]; };
// procedural wood: vertical grain streaks over a base colour, different in every square
function wood(g, X, Y, w, h, dark, seed) {
  g.save(); g.beginPath(); g.rect(X, Y, w, h); g.clip(); g.fillStyle = dark ? C.dark : C.light; g.fillRect(X, Y, w, h);
  for (let i = 0; i < 90; i++) { const r = (n) => rnd(seed * 31.7 + i * 7.3 + n), a = X + r(1) * w, y = Y + (r(2) * 1.3 - .3) * h, len = h * (.25 + r(3) * .9), up = r(4) > .5; g.strokeStyle = dark ? (up ? 'rgba(146,112,86,.20)' : 'rgba(48,33,24,.20)') : (up ? 'rgba(222,203,164,.22)' : 'rgba(126,100,64,.15)'); g.lineWidth = .8 + r(5) * (r(6) > .85 ? 9 : 2.6); g.beginPath(); g.moveTo(a, y); g.bezierCurveTo(a + (r(7) - .5) * 9, y + len * .3, a + (r(8) - .5) * 9, y + len * .7, a + (r(9) - .5) * 7, y + len); g.stroke(); }
  g.restore();
}
const [WB, wb] = mk(1656, 1656); for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) wood(wb, f * 207, r * 207, 207, 207, (r + f) % 2, r * 8 + f + 1);
const [WC, wc] = mk(1920, 1080); for (let r = 0; r < 9; r++) for (let f = 0; f < 16; f++) { wood(wc, f * 120, r * 120, 120, 120, 1, 90 + r * 16 + f); if ((r + f) % 2) { wc.fillStyle = 'rgba(35,22,14,.16)'; wc.fillRect(f * 120, r * 120, 120, 120); } }
const [BG, bg] = mk(1920, 1080); { bg.fillStyle = C.bg; bg.fillRect(0, 0, 1920, 1080); for (let i = 0; i < 5200; i++) { bg.fillStyle = rnd(i) > .5 ? 'rgba(255,255,255,.022)' : 'rgba(20,40,80,.03)'; const v = rnd(i + .7) > .5; bg.fillRect(rnd(i + .2) * 1960 - 40, rnd(i + .4) * 1080, v ? 2 : 50, v ? 50 : 2); } bg.fillStyle = C.side; bg.fillRect(1062, 0, 858, 1080); }

function camera(t) { // eased blend between zoom keys
  let s = [B.x + B.s / 2, B.y + B.s / 2], z = 1;
  for (const k of T.zoom) { if (k.t > t) break; const e = io((t - k.t) / .8), c = k.s ? xy(k.s) : s.slice(); if (k.s && z < 1.01) s = c; else if (k.s) s = [lerp(s[0], c[0], e), lerp(s[1], c[1], e)]; z = lerp(z, k.z, e); }
  return [s[0], s[1], z];
}
function board(t) {
  const i = last(T.board, t), b = T.board[i], prev = T.board[i - 1], next = T.board[i + 1]; if (!b) return;
  const m = b.mv, D = m ? Math.min(.36, next ? (next.t - b.t) * .85 : .36) : .3, k = (t - b.t) / D, land = b.t + D * .8;
  x.save(); rr(B.x - 7, B.y - 7, B.s + 14, B.s + 14, 14); x.fillStyle = '#4a3a2e'; x.fill(); rr(B.x, B.y, B.s, B.s, 8); x.clip();
  const [cx, cy, z] = camera(t); let sh = m?.cap && t > land ? Math.max(0, 1 - (t - land) / .25) * 5 : 0;
  x.translate(cl(cx, B.x, B.x + B.s) + Math.sin(t * 90) * sh, cl(cy, B.y, B.y + B.s) + Math.cos(t * 77) * sh); x.scale(z, z); x.translate(-cx, -cy);
  x.drawImage(WB, B.x, B.y, B.s, B.s);
  if (m) for (const [s, a] of [[m.from, .8], [m.to, .8 * out(k * 1.4)]]) { const [a1, b1] = xy(s); x.globalAlpha = a; x.fillStyle = '#a98528'; x.fillRect(a1 - q / 2, b1 - q / 2, q, q); } x.globalAlpha = 1;
  const A = T.ann.filter((a) => a.t <= t && t < (a.end ?? 1e9) + .2), fade = (a) => Math.min(1, 1 - (t - (a.end ?? 1e9)) / .2);
  for (const a of A) { x.globalAlpha = fade(a) * out((t - a.t) / .3);
    if (a.k === 'col') { const [a1] = xy(a.a[0] + 1), e = out((t - a.t) / .7); x.fillStyle = 'rgba(255,209,102,.45)'; x.fillRect(a1 - q / 2, B.y + B.s * (1 - e), q, B.s * e); }
    if (a.k === 'sq') { const [a1, b1] = xy(a.a), e = back((t - a.t) / .35), h = q * .5 * (1.25 - .25 * e) - 5; x.fillStyle = a.c === 'g' ? 'rgba(255,194,75,.45)' : 'rgba(255,90,76,.42)'; x.fillRect(a1 - q / 2, b1 - q / 2, q, q); x.strokeStyle = a.c === 'g' ? '#e89a00' : '#e03c2e'; x.lineWidth = 7; x.strokeRect(a1 - h, b1 - h, h * 2, h * 2); } }
  x.globalAlpha = 1; font(21, 800); x.textBaseline = 'alphabetic';
  for (let n = 0; n < 8; n++) { x.fillStyle = n % 2 ? '#c9b48d' : '#7a5f49'; x.textAlign = 'left'; x.fillText(FL ? n + 1 : 8 - n, B.x + 6, B.y + n * q + 22); x.fillStyle = n % 2 ? '#7a5f49' : '#c9b48d'; x.textAlign = 'right'; x.fillText('abcdefgh'[FL ? 7 - n : n], B.x + (n + 1) * q - 7, B.y + B.s - 8); }
  if (b.check) { const c = b.fen.split(' ')[1], s = Object.keys(b.p).find((s) => b.p[s] === c + 'k'), [a1, b1] = xy(s), pu = .6 + .25 * Math.sin((t - b.t) * 7); const g = x.createRadialGradient(a1, b1, 4, a1, b1, q * .72); g.addColorStop(0, `rgba(255,50,40,${pu * out(k)})`); g.addColorStop(1, 'rgba(255,50,40,0)'); x.fillStyle = g; x.fillRect(a1 - q / 2, b1 - q / 2, q, q); }
  const shadow = (px, py, a = .28, w = .36) => { x.fillStyle = `rgba(12,22,40,${a})`; x.beginPath(); x.ellipse(px, py + q * .4, q * w, q * .1, 0, 0, 7); x.fill(); };
  const still = { ...b.p }; let rk = null;
  if (m && k < 1) { delete still[m.to]; if (m.castle) { const r = m.to[1]; rk = ['h' + r, 'f' + r]; delete still[rk[1]]; } if (m.cap && prev) { const v = prev.p[m.to]; if (v && k < .8) { const [a, c] = xy(m.to); shadow(a, c); sprite(v, a, c); } } }
  const re = !m && prev ? out(k) : 1;
  for (const s in still) { const [a, c] = xy(s), same = re >= 1 || prev.p[s] === still[s]; let sq = 1; if (m && s === m.to) { const d = (t - b.t - D) / .22; if (d < 1) sq = 1 - .1 * Math.sin(Math.PI * cl(d)); } const sad = A.find((n) => n.k === 'sad' && n.a === s), sd = sad ? out((t - sad.t) / .6) : 0; x.globalAlpha = same ? 1 : re; shadow(a, c); sprite(still[s], a, c, same ? 1 : lerp(.7, 1, re), sq * (1 - .07 * sd), -.13 * sd); x.globalAlpha = 1; }
  if (!m && prev && k < 1) for (const s in prev.p) if (b.p[s] !== prev.p[s]) { const [a, c] = xy(s); x.globalAlpha = 1 - re; sprite(prev.p[s], a, c, 1 - .3 * re); x.globalAlpha = 1; }
  // captured piece bursts into board-coloured squares
  if (m?.cap && prev) { const d = (t - land) / .6; if (d > 0 && d < 1) { const [a, c] = xy(m.to); for (let n = 0; n < 22; n++) { const an = rnd(n + b.t) * 6.28, v = q * (.5 + rnd(n + 9) * 1.3), sz = (7 + rnd(n + 3) * 15) * (1 - d); x.save(); x.translate(a + Math.cos(an) * v * out(d), c + Math.sin(an) * v * out(d) + 60 * d * d); x.rotate(an + d * 5); x.fillStyle = n % 3 ? (m.c === 'w' ? '#4b4a49' : '#fff') : m.c === ME ? C.gold : C.red; x.fillRect(-sz / 2, -sz / 2, sz, sz); x.restore(); } x.strokeStyle = m.c === ME ? C.gold : C.red; x.globalAlpha = 1 - d; x.lineWidth = 9 * (1 - d); x.beginPath(); x.arc(a, c, q * (.4 + out(d) * .8), 0, 7); x.stroke(); x.globalAlpha = 1; } }
  for (const a of A) if (a.k === 'ar') { const [x1, y1] = xy(a.a), [x2, y2] = xy(a.b), e = out((t - a.t) / .4), kn = Math.abs(x1 - x2) > 9 && Math.abs(y1 - y2) > 9 && Math.abs(Math.abs(x1 - x2) - Math.abs(y1 - y2)) > 9; x.globalAlpha = fade(a) * .9; x.strokeStyle = x.fillStyle = a.c === 'g' ? '#f5a400' : '#f2402f'; x.lineWidth = 17; x.lineCap = 'butt'; x.lineJoin = 'round';
    const long = Math.abs(y2 - y1) > Math.abs(x2 - x1), pts = kn ? [[x1, y1], long ? [x1, y2] : [x2, y1], [x2, y2]] : [[x1, y1], [x2, y2]]; let L = pts.slice(1).map((p, n) => Math.hypot(p[0] - pts[n][0], p[1] - pts[n][1])), tot = L.reduce((a, b) => a + b) - q * .12, rem = tot * e; const off = q * .3; x.beginPath(); let hx, hy, an;
    for (let n = 0; n < L.length && rem > 0; n++) { const [p, r] = [pts[n], pts[n + 1]], u = Math.min(1, rem / L[n]); an = Math.atan2(r[1] - p[1], r[0] - p[0]); hx = lerp(p[0], r[0], u); hy = lerp(p[1], r[1], u); const fin = rem <= L[n] + .01, bk = fin ? q * .24 : 0; if (!n) x.moveTo(p[0] + Math.cos(an) * off, p[1] + Math.sin(an) * off); if (!fin || rem > off + bk || n) x.lineTo(hx - Math.cos(an) * bk, hy - Math.sin(an) * bk); rem -= L[n]; }
    x.stroke(); if (an !== undefined && tot * e > off) { x.save(); x.translate(hx, hy); x.rotate(an); x.beginPath(); x.moveTo(0, 0); x.lineTo(-q * .32, -q * .2); x.lineTo(-q * .32, q * .2); x.fill(); x.restore(); } x.globalAlpha = 1; }
  if (m && k < 1) { const e = io(k), fly = (k0, f, g, lift) => { const [a, c] = xy(f), [d, h] = xy(g), px = lerp(a, d, e), py = lerp(c, h, e), up = Math.sin(Math.PI * e) * lift; for (let n = 3; n > 0; n--) { const o = io(k - n * .07); x.globalAlpha = .13; sprite(k0, lerp(a, d, o), lerp(c, h, o) - Math.sin(Math.PI * o) * lift); } x.globalAlpha = 1; shadow(px, py, .22, .36 + up / q * .15); sprite(k0, px, py - up, 1 + up / q * .35); }; fly(m.p, m.from, m.to, q * (m.p[1] === 'n' ? .62 : .26)); if (rk) fly(m.c + 'r', rk[0], rk[1], q * .6); }
  for (const a of A) if (a.k === 'sad') { const [a1, b1] = xy(a.a), d = ((t - a.t) % 1.5) / 1.5; if (t - a.t > .25) { const py = b1 - q * .12 + d * d * q * .5; x.globalAlpha = fade(a) * (d < .8 ? 1 : (1 - d) * 5); x.fillStyle = '#54c4ff'; x.strokeStyle = '#0c4f7c'; x.lineWidth = 2; x.beginPath(); x.moveTo(a1 - q * .2, py - 13); x.bezierCurveTo(a1 - q * .2 + 12, py + 3, a1 - q * .2 + 8, py + 12, a1 - q * .2, py + 12); x.bezierCurveTo(a1 - q * .2 - 8, py + 12, a1 - q * .2 - 12, py + 3, a1 - q * .2, py - 13); x.fill(); x.stroke(); x.globalAlpha = 1; } }
  x.restore();
}
const evAt = (t) => { let v = 19; for (const b of T.board) { if (b.t > t) break; if (b.ev !== null) v = lerp(v, cl(b.ev, -1000, 1000), io((t - b.t - .1) / .7)); } return v; };
function evalBar(t) {
  const v = evAt(t), f = 1 / (1 + Math.exp(-v / 260)), X = 56, w = 34; rr(X, B.y - 7, w, B.s + 14, 10); x.save(); x.clip(); x.fillStyle = '#4b4a49'; x.fillRect(X, 0, w, 1080); const h = (B.s + 14) * f; x.fillStyle = '#f2f4f8'; x.fillRect(X, FL ? B.y - 7 : B.y - 7 + B.s + 14 - h, w, h); x.restore();
  x.fillStyle = C.red; x.fillRect(X - 5, B.y + B.s / 2 - 1.5, w + 10, 3);
  font(17, 800); x.textAlign = 'center'; const s = Math.abs(v) >= 995 ? '10+' : (Math.abs(v) / 100).toFixed(1); x.fillStyle = v >= 0 ? '#1b2233' : '#fff'; x.fillText(s, X + w / 2, (v >= 0) !== FL ? B.y + B.s - 8 : B.y + 18);
}
const word = (w, sz) => { const mv = w.k[0] === 'm'; font(mv ? sz * 1.12 : sz, 800); w._w = x.measureText(w.x).width + (mv ? sz * .46 : 0); return w._w; };
function lay(p, sz, W) { const L = [[]]; let c = 0; font(sz); const sp = sz * .24; for (const w of p.w) { const n = word(w, sz); if (c && c + n > W) { L.push([]); c = 0; } L.at(-1).push({ w, x: c, n }); c += n + sp; } return L; }
function phrase(p, t, X, Y, sz, W, al) {
  const L = lay(p, sz, W), lh = sz * 1.2; L.forEach((l, i) => l.forEach(({ w, x: wx, n }) => {
    const k = (t - w.t + .06) / .2; if (k <= 0) return; const e = out(k), live = t < w.e + .08, y = Y + i * lh + (1 - e) * sz * .35; x.globalAlpha = al * e; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    if (w.k[0] === 'm') { const s = w.k === 'mw' ? C.gold : w.k === 'mb' ? C.red : C.dim, b = back(k / 1.6), px = X + wx + n / 2, py = y - sz * .33; x.save(); x.translate(px, py); x.scale(.75 + .25 * b, .75 + .25 * b); x.fillStyle = s; rr(-n / 2, -sz * .58, n, sz * 1.14, sz * .17); x.fill(); font(sz * 1.02); x.textAlign = 'center'; x.fillStyle = w.k === 'm' ? C.ink : '#121a2a'; x.fillText(w.x, 0, sz * .36); x.restore(); }
    else { font(sz); x.fillStyle = w.k === 'gold' ? C.gold : w.k === 'red' ? C.red : C.ink; if (w.k !== 'n') { const b = back(k / 1.8), px = X + wx + n / 2; x.save(); x.translate(px, y - sz * .3); x.scale(.8 + .2 * b, .8 + .2 * b); x.textAlign = 'center'; x.fillText(w.x, 0, sz * .3); x.restore(); } else x.fillText(w.x, X + wx, y); if (live && al > .9) { x.globalAlpha = .9; x.fillRect(X + wx, y + sz * .14, n * cl((t - w.t) / Math.max(.05, w.e - w.t)), 5); } } })); x.globalAlpha = 1; return L.length * lh;
}
function captions(t) {
  let i = T.phrases.findLastIndex((p) => p.t - .22 <= t); if (i < 0) return; if (i && t < T.phrases[i].t - .06 && T.phrases[i].ch !== T.phrases[i - 1].ch) i--; const p = T.phrases[i], ch = T.chapters.findLastIndex((c) => c.t <= t); if (p.ch !== ch) return;
  const sz = 72, Y = 500, e = out((t - p.t + .22) / .2), pr = T.phrases[i - 1]; const hero = T.hero && t >= T.hero.t && t <= T.hero.end;
  if (pr && pr.ch === p.ch && !hero && !(T.recap.length && t > T.recap[0].t - .1)) { const s0 = lerp(sz, 40, e), H = lay(pr, 40, P.w).length * 48, y = lerp(Y, Y - 92 - H + 48, e); phrase(pr, t + 9, P.x, y, s0, lerp(P.w, P.w, e), lerp(1, .5, e)); }
  phrase(p, t, P.x, Y, sz, P.w, 1);
}
const quad = (X, Y, s, n, c) => { for (let i = 0; i < n; i++) { x.fillStyle = c; x.globalAlpha = i % 2 ? .35 : 1; x.fillRect(X + i * s, Y, s - 4, s - 4); } x.globalAlpha = 1; };
function header(t) {
  const c = T.chapters[last(T.chapters, t)] ?? T.chapters[0]; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; quad(P.x, 62, 22, 3, C.gold); font(30, 700); x.fillStyle = C.ink; x.fillText(c.title, P.x + 84, 82); 
}
const played = (t) => T.board[last(T.board, t)];
function moveHero(t) { // the last played move, large
  const b = played(t); if (!b?.mv) return; const k = (t - b.t) / .35, e = back(k), sz = 150, y = 262; font(sz); const c = b.mv.c === ME ? C.gold : C.red; x.save(); x.translate(P.x, y); x.globalAlpha = out(k); x.translate((1 - out(k)) * 40, 0);
  sprite(b.mv.p, 62, -46, 1.16 * (.8 + .2 * e)); x.textAlign = 'left'; x.fillStyle = c; x.fillText(b.mv.san, 138, 0); x.restore(); x.globalAlpha = 1;
}
function moveList(t) {
  const b = played(t); if (!b) return; const R = []; for (let i = 0; i < b.san.length; i += 2) R.push([i / 2 + 1, b.san[i], b.san[i + 1]]); const cols = 3, rows = 4, max = cols * rows, s = Math.max(0, R.length - max), cw = P.w / 3, y0 = 818; x.fillStyle = C.line; x.fillRect(P.x, y0 - 44, P.w, 2); x.textAlign = 'left';
  R.slice(s).forEach((r, i) => { const X = P.x + Math.floor(i / rows) * cw, Y = y0 + (i % rows) * 46, lastR = s + i === R.length - 1; font(26, 600); x.fillStyle = C.mute; x.fillText(r[0] + '.', X, Y); for (const j of [1, 2]) if (r[j]) { const act = lastR && (j === 2 || !r[2]); font(28, act ? 800 : 600); x.fillStyle = act ? ((j === 1) === (ME === 'w') ? C.gold : C.red) : '#e3eaf3'; x.fillText(r[j], X + 44 + (j - 1) * 98, Y); } });
}
function progress(t) { const n = 64, s = 1808 / n, f = t / T.total * n; for (let i = 0; i < n; i++) { const on = i < f, tick = T.chapters.some((c) => c.title && Math.floor(c.t / T.total * n) === i && i); x.fillStyle = on ? C.gold : tick ? '#a9bbd3' : '#4a6286'; x.globalAlpha = on ? (i % 2 ? .6 : 1) : 1; const k = cl(f - i); const h = 12 * (on ? .5 + .5 * out(k * 2) : 1); x.fillRect(56 + i * s, 1020 + (12 - h) / 2, s - 5, h); } x.globalAlpha = 1; }
function quiz(t) { const z = T.quiz.find((z) => t > z.t - .1 && t < z.t + z.d + .25); if (!z) return false; const u = cl((t - z.t) / z.d), e = back((t - z.t + .1) / .4), X = P.x + 90, Y = 215; x.save(); x.translate(X, Y); x.scale(e, e); x.lineWidth = 16; x.strokeStyle = C.deep; x.beginPath(); x.arc(0, 0, 78, 0, 7); x.stroke(); x.strokeStyle = C.gold; x.beginPath(); x.arc(0, 0, 78, -Math.PI / 2 + u * 6.283, Math.PI * 1.5); x.stroke(); font(84); x.textAlign = 'center'; x.fillStyle = C.ink; x.fillText(Math.max(1, Math.ceil(z.d * (1 - u))), 0, 29); x.restore(); font(76); x.textAlign = 'left'; x.fillStyle = C.gold; x.globalAlpha = out((t - z.t) / .3); x.fillText('Your move', P.x + 204, 242); x.globalAlpha = 1; return true; }
const RC = T.recapItems;
function recap(t) { RC.forEach((s, i) => { const r = T.recap[i], k = (t - r.t) / .4, Y = 128 + i * 66, on = k > 0, act = on && (!T.recap[i + 1] || t < T.recap[i + 1].t); x.globalAlpha = on ? 1 : .4; x.fillStyle = on ? C.gold : C.dim; const sc = on ? back(k) : 1; x.save(); x.translate(P.x + 23, Y + 23); x.scale(sc, sc); x.fillRect(-23, -23, 46, 46); font(32); x.textAlign = 'center'; x.fillStyle = on ? '#121a2a' : C.ink; x.fillText(i + 1, 0, 11); x.restore(); x.textAlign = 'left'; font(38, act ? 800 : 600); x.fillStyle = act ? C.ink : '#d3deec'; if (on) { x.globalAlpha = out(k); x.fillText(s, P.x + 66 + (1 - out(k)) * 20, Y + 37); } x.globalAlpha = 1; }); }
function heroTitle(t) { const h = T.hero; if (!h || t < h.t || t > h.end) return false; const k = (i) => out((t - h.t - i * .12) / .5); font(150); x.textAlign = 'left'; T.title.forEach((s, i) => { x.save(); x.beginPath(); x.rect(P.x - 10, 110 + i * 130, P.w + 20, 138); x.clip(); x.fillStyle = i ? C.gold : C.ink; fit(s, 150, P.w); x.fillText(s, P.x - 6, 226 + i * 128 + (1 - k(i)) * 150); x.restore(); }); return true; }
function card(t) { for (const c of T.cards) { const u = t - c.t; if (u < 0 || u > c.d) continue; const s = 120, W = 16, H = 9; for (let r = 0; r < H; r++) for (let f = 0; f < W; f++) { const d = (f + r) / (W + H) * .42, a = out((u - d) / .22), z = out((u - c.d + .66 - d) / .22), k = a * (1 - z); if (k <= 0) continue; const n = s * k + (k > .99 ? 1 : 0); x.drawImage(WC, f * s, r * s, s, s, f * s + (s - n) / 2, r * s + (s - n) / 2, n, n); }
    const a = out((u - .38) / .35), z = cl((u - c.d + .72) / .15); if (a > 0 && z < 1) { x.globalAlpha = a * (1 - z); x.fillStyle = '#f6ead0'; x.textAlign = 'left'; let sz = 190; font(sz); sz = Math.min(sz, sz * 1560 / x.measureText(c.title).width); font(sz); x.fillText(c.title, 180, 540 + sz * .33 + (1 - a) * 60); for (let i = 0; i < T.cards.length; i++) { x.fillStyle = C.gold; x.globalAlpha = (i < c.n ? 1 : .18) * a * (1 - z); x.fillRect(184 + i * 62, 300, 46, 46); } x.globalAlpha = 1; } } }
function endCard(t) { const u = t - T.total + 7.6; if (u < 0) return; const k = out(u / .5); x.globalAlpha = k; x.fillStyle = C.bg; x.fillRect(0, 0, 1920, 1080); font(104); x.textAlign = 'left'; x.fillStyle = C.ink; x.fillText(T.end2[0], 120, 250); x.fillStyle = C.gold; x.fillText(T.end2[1], 120, 366); x.fillStyle = C.side; x.strokeStyle = C.dim; x.lineWidth = 4; rr(120, 480, 800, 450, 18); x.fill(); x.stroke(); x.beginPath(); x.arc(1420, 620, 150, 0, 7); x.fill(); x.stroke(); font(40, 700); x.fillStyle = '#d3deec'; x.fillText('Watch next', 120, 992); x.textAlign = 'center'; x.fillText('Subscribe', 1420, 836); sprite('bn', 1630, 300 + Math.sin(t * 2) * 6, 2.6); x.globalAlpha = 1; }
function draw(t) {
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.imageSmoothingQuality = 'high'; x.textBaseline = 'alphabetic'; x.drawImage(BG, 0, 0);
  board(t); evalBar(t); const rc = T.recap.length && t >= T.recap[0].t - .01; if (!heroTitle(t)) { header(t); if (!quiz(t)) rc ? recap(t) : moveHero(t); } captions(t); moveList(t); progress(t); endCard(t); card(t);
}
function thumb() { const t = Math.min(T.hero.t, Math.max(T.hero.t - .55, (T.board.findLast((b) => b.t < T.hero.t && b.mv)?.t ?? 0) + .45)); x.setTransform(1, 0, 0, 1, 0, 0); draw(t); x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = C.side; x.fillRect(1062, 0, 858, 1080); x.drawImage(BG, 0, 985, 1060, 95, 0, 985, 1060, 95); x.textAlign = 'left'; fit(T.title[0], 196, 780); x.fillStyle = C.ink; x.fillText(T.title[0], 1092, 250); fit(T.title[1], 196, 780); x.fillStyle = C.gold; x.fillText(T.title[1], 1092, 430); sprite(T.thumb.piece, 1290, 720, 4); if (T.thumb.cross !== false) { x.strokeStyle = C.red; x.lineWidth = 34; x.lineCap = 'round'; x.beginPath(); x.moveTo(1120, 540); x.lineTo(1470, 890); x.moveTo(1470, 540); x.lineTo(1120, 890); x.stroke(); } x.fillStyle = C.red; fit(T.thumb.text[0], 88, 370); x.fillText(T.thumb.text[0], 1520, 700); fit(T.thumb.text[1], 88, 370); x.fillText(T.thumb.text[1], 1520, 796); }
window.draw = draw; window.thumb = thumb; window.total = Math.round(T.total * 60);
window.ready = true;
