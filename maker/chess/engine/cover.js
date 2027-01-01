// The cover of a vertical video: one big piece, the title, and the king it is after. Reads job/cover.json.
// Instagram and TikTok crop covers to the middle 3:4 in the profile grid, so everything that matters is between y 260 and 1660.
import { makeSprites, ORIGIN, RES } from './pieces.js';

const C = await (await fetch(new URL('../job/cover.json', import.meta.url))).json();
const W = 1080, H = 1920, TAU = Math.PI * 2;
const COLORS = { // background, main, second
  uranium: ['#04140a', '#8dff2e', '#25e6b0'], ultraviolet: ['#0e0520', '#c56bff', '#ff4fc8'], magma: ['#1a0502', '#ff5a24', '#ffb02e'],
  ice: ['#03131f', '#4fd2ff', '#9a8cff'], rose: ['#1c0410', '#ff5aa0', '#b46bff'], toxicgold: ['#171002', '#ffc62e', '#ff7a2e'],
};
const [BG, AC, A2] = COLORS[C.theme] ?? COLORS.uranium;
const a = (hex, alpha) => hex + Math.round(alpha * 255).toString(16).padStart(2, '0');
await Promise.all(['100px Anton', '40px Archivo'].map((f) => document.fonts.load(f)));
const sprites = makeSprites();
const X = document.getElementById('c').getContext('2d');
const rng = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

const eyeLine = { k: [0, -49, 1], q: [0, -41, .8], r: [0, -40, .78], b: [0, -50, .66], n: [-19, -59, .72], p: [0, -57, .6] };

/** A piece standing with its base at (x, y); k is pixels per unit, and a piece is about 92 units tall. */
function piece(id, x, y, k, turn, glow, face) {
  const s = sprites[id], dark = id[0] === 'b';
  X.save(); X.translate(x, y); X.rotate(turn); X.scale(k, k);
  const put = () => X.drawImage(s, -ORIGIN.x - 50, -ORIGIN.y - 92, s.width / RES, s.height / RES);
  X.shadowColor = glow; X.shadowBlur = 90; put(); X.shadowBlur = 30; put(); X.shadowBlur = 0; put();
  const [fx, fy, fs] = eyeLine[id[1]], side = id[1] === 'n';
  X.translate(fx, fy); X.scale(fs, fs); X.lineCap = X.lineJoin = 'round';
  const ink = dark ? '#f8f7fb' : '#1b1c24';
  for (const e of side ? [1] : [-1, 1]) {
    const ex = e * 13;
    if (face === 'angry') {
      X.fillStyle = AC; X.strokeStyle = '#0b0a10'; X.lineWidth = 2.6; X.shadowColor = AC; X.shadowBlur = 40;
      X.beginPath(); X.moveTo(ex - e * 9, -1); X.lineTo(ex + e * 9, -8); X.quadraticCurveTo(ex + e * 9, 7, ex, 7); X.quadraticCurveTo(ex - e * 8, 7, ex - e * 9, -1); X.closePath();
      X.fill(); X.shadowBlur = 0; X.stroke();
      X.fillStyle = '#fff'; X.beginPath(); X.ellipse(ex - e * 1, 1.5, 2.3, 3.2, 0, 0, TAU); X.fill();
      X.strokeStyle = ink; X.lineWidth = 4; X.beginPath(); X.moveTo(ex - e * 10, -5); X.lineTo(ex + e * 10, -13); X.stroke();
    } else {
      X.fillStyle = '#fff'; X.strokeStyle = '#08070b'; X.lineWidth = 1.8; X.beginPath(); X.ellipse(ex, 0, 8.8, 10.4, 0, 0, TAU); X.fill(); X.stroke();
      X.fillStyle = '#08070b'; X.beginPath(); X.arc(ex - 3.4, -2.6, 2.7, 0, TAU); X.fill();
      X.strokeStyle = ink; X.lineWidth = 2.6; X.beginPath(); X.moveTo(ex - e * 7, -17); X.lineTo(ex + e * 7, -13); X.stroke();
    }
  }
  if (!side) {
    X.strokeStyle = ink; X.lineWidth = 3; X.beginPath();
    if (face === 'angry') { X.moveTo(-9, 17); X.quadraticCurveTo(2, 12, 10, 18); } else { X.moveTo(-8, 17); X.quadraticCurveTo(-4, 13, 0, 16.5); X.quadraticCurveTo(4, 20, 8, 16); }
    X.stroke();
  }
  X.restore();
}

function floor() {
  const horizon = 760, p = (u, v) => { const z = 1 + v * .42; return [W / 2 + (u * 620) / z + 60 / z, horizon + 900 / z]; };
  for (let v = 0; v < 11; v++) for (let u = -7; u < 7; u++) {
    const light = (u + v) % 2 === 0, far = v / 11;
    X.beginPath(); for (const [i, j] of [[u, v - 1], [u + 1, v - 1], [u + 1, v], [u, v]]) X.lineTo(...p(i, j)); X.closePath();
    X.fillStyle = light ? a(AC, .5 * (1 - far) ** 1.4) : 'rgba(0,0,0,.35)'; X.fill();
  }
}

function text(str, y, max, fill, turn) {
  const s = str.toUpperCase();
  X.font = '100px Anton'; const size = Math.min(max, (100 * 900) / X.measureText(s).width);
  X.save(); X.translate(W / 2, y); X.rotate(turn); X.font = `${size}px Anton`; X.textAlign = 'center'; X.lineJoin = 'round';
  X.shadowColor = 'rgba(0,0,0,.8)'; X.shadowBlur = 40; X.shadowOffsetY = 14;
  X.strokeStyle = '#07070a'; X.lineWidth = size * .17; X.strokeText(s, 0, 0); X.shadowColor = 'transparent'; X.shadowOffsetY = 0;
  if (fill !== '#ffffff') { X.shadowColor = a(fill, .7); X.shadowBlur = 46; }
  X.fillStyle = fill; X.fillText(s, 0, 0); X.shadowBlur = 0; X.fillText(s, 0, 0);
  X.restore();
  return size;
}

window.cover = () => {
  X.setTransform(1, 0, 0, 1, 0, 0); X.fillStyle = BG; X.fillRect(0, 0, W, H);
  const cx = W / 2, cy = 760;
  X.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 22; i++) { // rays
    const t = (i / 22) * TAU + .12, w = i % 2 ? .075 : .045, g = X.createRadialGradient(cx, cy, 80, cx, cy, 1250);
    g.addColorStop(0, a(i % 3 ? AC : A2, .34)); g.addColorStop(1, a(AC, 0)); X.fillStyle = g;
    X.beginPath(); X.moveTo(cx, cy); X.lineTo(cx + Math.cos(t - w) * 1500, cy + Math.sin(t - w) * 1500); X.lineTo(cx + Math.cos(t + w) * 1500, cy + Math.sin(t + w) * 1500); X.fill();
  }
  const halo = X.createRadialGradient(cx, cy, 0, cx, cy, 760); halo.addColorStop(0, a(AC, .75)); halo.addColorStop(.45, a(A2, .25)); halo.addColorStop(1, a(AC, 0));
  X.fillStyle = halo; X.fillRect(0, 0, W, H); X.globalCompositeOperation = 'source-over';
  floor();
  const r = rng(7); // sparks
  for (let i = 0; i < 90; i++) { X.fillStyle = a(i % 3 ? AC : '#ffffff', .25 + r() * .6); X.beginPath(); X.arc(r() * W, r() * 1250, 1.5 + r() ** 3 * 9, 0, TAU); X.fill(); }

  if (C.rival) piece(C.rival, C.cross ? 835 : 850, 1085, C.cross ? 3.8 : 4.1, .2, a(A2, .9), 'scared');
  if (C.cross) { // it gets taken
    X.lineCap = 'round';
    for (const [col, w] of [['#07070a', 52], ['#ff3b30', 32]]) { X.strokeStyle = col; X.lineWidth = w; X.beginPath(); X.moveTo(690, 730); X.lineTo(1020, 1080); X.moveTo(1020, 730); X.lineTo(690, 1080); X.stroke(); }
  }
  piece(C.hero, C.rival ? 430 : 540, 1185, 8.6, C.rival ? -.07 : -.04, AC, 'angry');
  const shade = X.createLinearGradient(0, 1000, 0, H); shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(.35, 'rgba(0,0,0,.62)'); shade.addColorStop(1, 'rgba(0,0,0,.9)');
  X.fillStyle = shade; X.fillRect(0, 1000, W, H - 1000);

  text(C.main, 1600, 250, AC, -.035);
  text(C.top, 1346, 180, '#ffffff', -.035);
  if (C.kicker) {
    X.font = '44px Archivo'; const w = X.measureText(C.kicker).width + 64;
    X.save(); X.translate(W / 2, 322); X.fillStyle = AC; X.beginPath(); X.roundRect(-w / 2, -42, w, 84, 42); X.fill();
    X.fillStyle = '#07070a'; X.textAlign = 'center'; X.textBaseline = 'middle'; X.fillText(C.kicker, 0, 3); X.restore();
  }
};
