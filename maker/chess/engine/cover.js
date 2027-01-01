// The cover of a vertical video: the real position on a plain board with a few words, like a puzzle someone screenshotted.
// Kept flat on purpose: no glow, rays, faces or gradients. Reads job/cover.json { fen, flip, theme, big, small, circle, arrow }.
// Instagram and TikTok crop covers to the middle 3:4 in the profile grid, so everything is between y 240 and 1680.
import { makeSprites, ORIGIN, RES } from '../opening/pieces.js'; // the flat set; both engines sit side by side in the bundle

const C = await (await fetch(new URL('../job/cover.json', import.meta.url))).json();
const W = 1080, H = 1920, S = W / 8, TOP = 560;
const BOARDS = { // light, dark: ordinary board colours, one per theme so the grid is not all the same
  uranium: ['#ebecd0', '#739552'], ultraviolet: ['#e7e1ef', '#8a78a8'], magma: ['#f0d9b5', '#b58863'],
  ice: ['#dee3e6', '#8ca2ad'], rose: ['#f0e0de', '#b37a7c'], toxicgold: ['#efe5c8', '#b39a5c'],
};
const [LIGHT, DARK] = BOARDS[C.theme] ?? BOARDS.magma;
await Promise.all(['800 100px Bric', '500 50px Bric'].map((f) => document.fonts.load(f)));
const sprites = makeSprites();
const X = document.getElementById('c').getContext('2d');

const at = (sq) => {
  const f = sq.charCodeAt(0) - 97, r = 8 - Number(sq[1]);
  return C.flip ? [(7.5 - f) * S, TOP + (7.5 - r) * S] : [(f + .5) * S, TOP + (r + .5) * S];
};

function words(str, y, weight, max, color) {
  X.font = `${weight} ${max}px Bric`;
  const size = Math.min(max, (max * 960) / X.measureText(str).width);
  X.font = `${weight} ${size}px Bric`; X.fillStyle = color; X.textAlign = 'left'; X.textBaseline = 'alphabetic';
  X.fillText(str, 56, y);
}

/** A circle drawn by hand: a bit off round, and the ends miss each other. */
function circle(sq) {
  const [x, y] = at(sq), R = S * .62;
  X.strokeStyle = '#e0261c'; X.lineWidth = 11; X.lineCap = X.lineJoin = 'round'; X.beginPath();
  for (let i = 0; i <= 80; i++) {
    const t = -2.2 + (i / 80) * (Math.PI * 2 + .35), r = R * (1 + .045 * Math.sin(t * 2 + .6) + .03 * (i / 80));
    X.lineTo(x + Math.cos(t) * r * 1.04, y + Math.sin(t) * r * .97);
  }
  X.stroke();
}

function arrow([from, to]) {
  const [x1, y1] = at(from), [x2, y2] = at(to), t = Math.atan2(y2 - y1, x2 - x1), L = Math.hypot(x2 - x1, y2 - y1);
  X.save(); X.translate(x1, y1); X.rotate(t); X.fillStyle = 'rgba(255,170,0,.8)'; X.beginPath();
  for (const p of [[S * .3, -14], [L - 50, -14], [L - 50, -40], [L - 2, 0], [L - 50, 40], [L - 50, 14], [S * .3, 14]]) X.lineTo(...p);
  X.fill(); X.restore();
}

window.cover = () => {
  X.setTransform(1, 0, 0, 1, 0, 0); X.fillStyle = '#262421'; X.fillRect(0, 0, W, H);
  words(C.big, 420, 800, 150, '#ffffff');
  words(C.small, 505, 500, 56, '#b9b5ae');
  X.font = '700 24px Bric';
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const light = (r + f) % 2 === 0, x = f * S, y = TOP + r * S;
    X.fillStyle = light ? LIGHT : DARK; X.fillRect(x, y, S, S); X.fillStyle = light ? DARK : LIGHT;
    if (f === 0) { X.textAlign = 'left'; X.fillText(C.flip ? r + 1 : 8 - r, x + 7, y + 26); }
    if (r === 7) { X.textAlign = 'right'; X.fillText('abcdefgh'[C.flip ? 7 - f : f], x + S - 7, y + S - 9); }
  }
  const k = S / 104;
  C.fen.split(' ')[0].split('/').forEach((row, r) => {
    let f = 0;
    for (const c of row) {
      if (/\d/.test(c)) { f += Number(c); continue; }
      const [x, y] = at('abcdefgh'[f++] + (8 - r)), s = sprites[(c === c.toLowerCase() ? 'b' : 'w') + c.toLowerCase()];
      X.drawImage(s, x - (ORIGIN.x + 50) * k, y - (ORIGIN.y + 49) * k, (s.width / RES) * k, (s.height / RES) * k);
    }
  });
  if (C.arrow) arrow(C.arrow);
  if (C.circle) circle(C.circle);
};
