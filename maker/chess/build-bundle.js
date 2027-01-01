// Builds the Remotion bundle that both shows share into chess/bundle. A run only adds its own public/job files.
import { cp, mkdir, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { bundle } from '@remotion/bundler';

const here = import.meta.dirname;
const publicDir = path.join(here, '.public');
const outDir = path.join(here, 'bundle');

await rm(publicDir, { recursive: true, force: true });
await rm(outDir, { recursive: true, force: true });
await mkdir(publicDir, { recursive: true });
await cp(path.join(here, 'engine'), path.join(publicDir, 'engine'), { recursive: true });
await cp(path.join(here, '../opening/engine'), path.join(publicDir, 'opening'), { recursive: true });
await bundle({ entryPoint: path.join(here, 'remotion/index.jsx'), publicDir, outDir });
await rm(publicDir, { recursive: true, force: true });
// Every run uploads this folder, so leave out the source maps, except the one Remotion insists on.
for (const f of await readdir(outDir)) if (f.endsWith('.map') && f !== 'bundle.js.map') await rm(path.join(outDir, f));
console.log(`bundle: ${outDir}`);
