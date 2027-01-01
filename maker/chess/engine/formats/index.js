// Loads the drawing code of the format this edit was planned for, with the same exports as engine.js.
import { E } from './kit.js';

export { scene, glow, W, H, FPS, B, END } from './kit.js';
const format = await import(`./${E.format}.js`);
export const init = format.init, draw = format.draw;
