// Original vector piece set, drawn in a 100-unit square (ground line y=92).
export const PAD = 30, UNIT = 160, RES = 4.5; // sprite canvas is UNIT units wide, origin offset (PAD, PAD+20)
const OY = 50;
const P = (s) => new Path2D(s);
const BASE = 'M22 92 Q18 92 18 88 V84 Q18 79 24 78 H76 Q82 79 82 84 V88 Q82 92 78 92 Z';
const SHAPES = {
  p: ['M50 20 A15.5 15.5 0 1 1 49.9 20 Z', 'M33 49 H67 Q71 49 71 53 Q71 57 67 57 H33 Q29 57 29 53 Q29 49 33 49 Z', 'M41 56 H59 C60 66 64 72 72 79 H28 C36 72 40 66 41 56 Z', BASE],
  r: ['M27 79 C31 70 31 62 31 44 H69 C69 62 69 70 73 79 Z', 'M21 16 Q21 14 23 14 H33 Q35 14 35 16 V22 H43 V16 Q43 14 45 14 H55 Q57 14 57 16 V22 H65 V16 Q65 14 67 14 H77 Q79 14 79 16 V34 Q79 37 76 39 L69 45 H31 L24 39 Q21 37 21 34 Z', BASE],
  b: ['M50 3.5 A6 6 0 1 1 49.9 3.5 Z', 'M50 13 C66 24 74 38 67 52 Q64 57 50 57 Q36 57 33 52 C26 38 34 24 50 13 Z', 'M33 56 H67 Q71 56 71 60 Q71 64 67 64 H33 Q29 64 29 60 Q29 56 33 56 Z', 'M40 63 H60 C61 70 65 75 73 79 H27 C35 75 39 70 40 63 Z', BASE],
  n: ['M27 79 C27 66 40 60 47 49 C41 53 36 54 31 60 C27 64 20 63 17 57 C14 51 18 46 22 40 C26 33 28 26 36 20 L35 8 L46 15 C67 14 80 33 79 58 C79 66 77 72 75 79 Z', BASE],
  q: ['M29 62 L14 27 L34 43 L36 15 L50 39 L64 15 L66 43 L86 27 L71 62 Z', 'M14 20 A5.6 5.6 0 1 1 13.9 20 Z', 'M36 7 A5.8 5.8 0 1 1 35.9 7 Z', 'M64 7 A5.8 5.8 0 1 1 63.9 7 Z', 'M86 20 A5.6 5.6 0 1 1 85.9 20 Z', 'M30 61 H70 Q74 61 74 65 Q74 69 70 69 H30 Q26 69 26 65 Q26 61 30 61 Z', 'M31 68 H69 C70 73 72 76 75 79 H25 C28 76 30 73 31 68 Z', BASE],
  k: ['M46 2 H54 V9 H61 V17 H54 V26 H46 V17 H39 V9 H46 Z', 'M50 32 C59 20 86 22 85 42 C84 54 73 58 70 66 H30 C27 58 16 54 15 42 C14 22 41 20 50 32 Z', 'M29 64 H71 Q75 64 75 68 Q75 72 71 72 H29 Q25 72 25 68 Q25 64 29 64 Z', 'M30 71 H70 L75 79 H25 Z', BASE],
};
export const CROWN = ['M29 62 L14 27 L34 43 L36 15 L50 39 L64 15 L66 43 L86 27 L71 62 Z', 'M14 20 A5.6 5.6 0 1 1 13.9 20 Z', 'M36 7 A5.8 5.8 0 1 1 35.9 7 Z', 'M64 7 A5.8 5.8 0 1 1 63.9 7 Z', 'M86 20 A5.6 5.6 0 1 1 85.9 20 Z', 'M30 61 H70 Q74 61 74 65 Q74 69 70 69 H30 Q26 69 26 65 Q26 61 30 61 Z'];
const SKIN = {
  w: { a: '#ffffff', b: '#e9ebf1', c: '#b3b9c8', line: '#23242d', hi: 'rgba(255,255,255,.95)', sh: 'rgba(70,78,110,.30)' },
  b: { a: '#77727f', b: '#48444f', c: '#232027', line: '#0b0a0e', hi: 'rgba(255,255,255,.34)', sh: 'rgba(0,0,0,.34)' },
  g: { a: '#fff6c9', b: '#ffcf3d', c: '#c97a08', line: '#4a2500', hi: 'rgba(255,255,255,.95)', sh: 'rgba(140,60,0,.35)' },
};
function newSprite() {
  const c = new OffscreenCanvas(UNIT * RES, UNIT * RES), x = c.getContext('2d');
  x.scale(RES, RES); x.translate(PAD, OY);
  return [c, x];
}
export function paint(x, list, skin) {
  const s = SKIN[skin], paths = list.map(P);
  x.lineJoin = x.lineCap = 'round';
  if (skin === 'b') { x.strokeStyle = 'rgba(214,218,240,.5)'; x.lineWidth = 10.5; for (const p of paths) x.stroke(p); }
  x.strokeStyle = s.line; x.lineWidth = 7.5;
  for (const p of paths) x.stroke(p);
  for (const p of paths) {
    const g = x.createLinearGradient(20, 5, 78, 92);
    g.addColorStop(0, s.a); g.addColorStop(.5, s.b); g.addColorStop(1, s.c);
    x.fillStyle = g; x.fill(p);
    x.save(); x.clip(p);
    x.translate(-5, -3); x.strokeStyle = s.sh; x.lineWidth = 11; x.stroke(p); x.translate(5, 3);
    x.translate(2.6, 2.6); x.strokeStyle = s.hi; x.lineWidth = 2.2; x.stroke(p);
    x.restore();
    x.strokeStyle = s.line; x.lineWidth = 2.6; x.stroke(p);
  }
}
export function makeSprites() {
  const out = {};
  for (const col of ['w', 'b']) for (const t in SHAPES) {
    const [c, x] = newSprite();
    paint(x, SHAPES[t], col);
    const line = SKIN[col].line;
    if (t === 'b') { x.strokeStyle = line; x.lineWidth = 3.4; x.stroke(P('M54 25 L46 39')); }
    if (t === 'n') {
      x.fillStyle = col === 'w' ? line : '#e9e6ef';
      x.beginPath(); x.ellipse(40, 32, 3.4, 4.2, .3, 0, 7); x.fill();
      x.beginPath(); x.ellipse(23, 54, 1.8, 2.4, .5, 0, 7); x.fill();
      x.strokeStyle = line; x.lineWidth = 2.6; x.stroke(P('M52 21 C64 27 69 40 68 56')); x.stroke(P('M26 59 Q30 58 32 55'));
    }
    if (t === 'r') { x.strokeStyle = line; x.lineWidth = 2.2; x.stroke(P('M33 45.5 H67')); }
    if (t === 'q') { x.fillStyle = col === 'w' ? '#b8bed0' : '#17151b'; x.beginPath(); x.ellipse(50, 52, 3.6, 4.6, 0, 0, 7); x.fill(); }
    out[col + t] = c;
  }
  const [c, x] = newSprite(); paint(x, CROWN, 'g'); out.crown = c;
  for (const [i, k] of [[36, 0], [50, 1], [64, 2]]) { x.fillStyle = ['#ff3d6e', '#37e6ff', '#ff3d6e'][k]; x.strokeStyle = '#4a2500'; x.lineWidth = 1.6; x.beginPath(); x.ellipse(i, 52, 3.4, 4.4, 0, 0, 7); x.fill(); x.stroke(); }
  return out;
}
/** A plain two-tone set. Each side: fill, `to` (bottom of a gradient), outline colour and width, inner line colour, optional outer halo. */
export function flatSprites(skins) {
  const out = {};
  for (const col of ['w', 'b']) for (const t in SHAPES) {
    const [c, x] = newSprite(), k = skins[col], paths = SHAPES[t].map(P), inner = k.inner || k.line, lw = k.width || 4.4;
    x.lineJoin = x.lineCap = 'round';
    if (k.halo) { x.strokeStyle = k.halo; x.lineWidth = lw * 2 + 5; for (const p of paths) x.stroke(p); }
    x.strokeStyle = k.line; x.lineWidth = lw * 2; for (const p of paths) x.stroke(p);
    const g = x.createLinearGradient(0, 0, 0, 92); g.addColorStop(0, k.fill); g.addColorStop(1, k.to || k.fill);
    for (const p of paths) { x.fillStyle = g; x.fill(p); x.strokeStyle = inner; x.lineWidth = lw * .5; x.save(); x.clip(p); x.lineWidth = lw * (k.inner && !k.to ? .7 : 1); x.stroke(p); x.restore(); }
    x.strokeStyle = x.fillStyle = inner; x.lineWidth = lw * .7;
    if (t === 'b') x.stroke(P('M54 25 L46 39'));
    if (t === 'n') { x.beginPath(); x.ellipse(40, 32, 3.2, 4, .3, 0, 7); x.fill(); x.stroke(P('M52 21 C64 27 69 40 68 56')); }
    out[col + t] = c;
  }
  return out;
}
export const newHeroCanvas = () => new OffscreenCanvas(UNIT * RES, UNIT * RES);
export const ORIGIN = { x: PAD, y: OY };
export { P as path };
