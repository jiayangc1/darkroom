// Original vector piece set, drawn in a 100-unit square (ground line y=92).
export const PAD = 30, UNIT = 160, RES = 4.5; // sprite canvas is UNIT units wide, origin offset (PAD, PAD+20)
const OY = 50;
const P = (s) => new Path2D(s);
const BASE = 'M22 92 Q18 92 18 88 V84 Q18 79 24 78 H76 Q82 79 82 84 V88 Q82 92 78 92 Z';
const SHAPES = {
  p: ['M50 17 A15.5 15.5 0 1 1 49.9 17 Z', 'M50 46 C61 46 65 55 66 64 C75 68 80 77 80 88 Q80 92 76 92 H24 Q20 92 20 88 C20 77 25 68 34 64 C35 55 39 46 50 46 Z'],
  r: ['M27 79 C31 70 31 62 31 44 H69 C69 62 69 70 73 79 Z', 'M21 16 Q21 14 23 14 H33 Q35 14 35 16 V22 H43 V16 Q43 14 45 14 H55 Q57 14 57 16 V22 H65 V16 Q65 14 67 14 H77 Q79 14 79 16 V34 Q79 37 76 39 L69 45 H31 L24 39 Q21 37 21 34 Z', BASE],
  b: ['M50 3.5 A6 6 0 1 1 49.9 3.5 Z', 'M50 13 C66 24 74 38 67 52 Q64 57 50 57 Q36 57 33 52 C26 38 34 24 50 13 Z', 'M33 56 H67 Q71 56 71 60 Q71 64 67 64 H33 Q29 64 29 60 Q29 56 33 56 Z', 'M40 63 H60 C61 70 65 75 73 79 H27 C35 75 39 70 40 63 Z', BASE],
  n: ['M27 79 C27 66 40 60 47 49 C41 53 36 54 31 60 C27 64 20 63 17 57 C14 51 18 46 22 40 C26 33 28 26 36 20 L35 8 L46 15 C67 14 80 33 79 58 C79 66 77 72 75 79 Z', BASE],
  q: ['M29 62 L14 27 L34 43 L36 15 L50 39 L64 15 L66 43 L86 27 L71 62 Z', 'M14 20 A5.6 5.6 0 1 1 13.9 20 Z', 'M36 7 A5.8 5.8 0 1 1 35.9 7 Z', 'M64 7 A5.8 5.8 0 1 1 63.9 7 Z', 'M86 20 A5.6 5.6 0 1 1 85.9 20 Z', 'M30 61 H70 Q74 61 74 65 Q74 69 70 69 H30 Q26 69 26 65 Q26 61 30 61 Z', 'M31 68 H69 C70 73 72 76 75 79 H25 C28 76 30 73 31 68 Z', BASE],
  k: ['M46 2 H54 V9 H61 V17 H54 V26 H46 V17 H39 V9 H46 Z', 'M50 32 C59 20 86 22 85 42 C84 54 73 58 70 66 H30 C27 58 16 54 15 42 C14 22 41 20 50 32 Z', 'M29 64 H71 Q75 64 75 68 Q75 72 71 72 H29 Q25 72 25 68 Q25 64 29 64 Z', 'M30 71 H70 L75 79 H25 Z', BASE],
};
const SKIN = { w: { a: '#ffffff', c: '#d5d5d3', line: '#33312f' }, b: { a: '#6c6a68', c: '#525150', line: '#2a2928' } };
function newSprite() {
  const c = new OffscreenCanvas(UNIT * RES, UNIT * RES), x = c.getContext('2d');
  x.scale(RES, RES); x.translate(PAD, OY);
  return [c, x];
}
// Flat two-tone pieces: solid fill, one soft shade down the right side, thin dark outline.
export function paint(x, list, skin) {
  const s = SKIN[skin], paths = list.map(P); x.lineJoin = x.lineCap = 'round';
  for (const p of paths) {
    x.fillStyle = s.a; x.fill(p); x.save(); x.clip(p); x.translate(-5, -2.5); x.strokeStyle = s.c; x.lineWidth = 1; const o = new Path2D(); o.rect(-60, -60, 260, 260); o.addPath(p); x.fillStyle = s.c; x.fill(o, 'evenodd'); x.restore();
    x.strokeStyle = s.line; x.lineWidth = 2.5; x.stroke(p);
  }
}
export function makeSprites() {
  const o = {};
  for (const col of ['w', 'b']) for (const t in SHAPES) {
    const [c, x] = newSprite(); paint(x, SHAPES[t], col); const l = SKIN[col].line; x.strokeStyle = x.fillStyle = l;
    if (t === 'b') { x.lineWidth = 3.6; x.stroke(P('M55 23 L47 39')); }
    if (t === 'n') { x.beginPath(); x.ellipse(40, 32, 2.8, 3.6, .3, 0, 7); x.fill(); }
    o[col + t] = c;
  }
  return o;
}
export const newHeroCanvas = () => new OffscreenCanvas(UNIT * RES, UNIT * RES);
export const ORIGIN = { x: PAD, y: OY };
export { P as path };
