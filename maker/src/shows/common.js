// Shared by every kind of show.
import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import config from '../config.js';
import { run } from '../exec.js';
import { uploadBundle } from '../api.js';

export class Stop extends Error {} // no point trying again

export const readJson = async (f) => JSON.parse(await readFile(f, 'utf8'));
export const dirOf = (r) => path.join(config.workDir, `${r.id}-${r.take}`);
export const BUNDLE = path.join(import.meta.dirname, '../../chess/bundle');

/** Returns once(name, fn, describe): results of finished steps stay on disk, so a retry continues where it stopped. */
export async function steps(dir, step) {
  const file = path.join(dir, 'done.json');
  const done = existsSync(file) ? await readJson(file) : {};
  return async (name, fn, describe) => {
    if (!done[name]) {
      await step(name, 'running');
      done[name] = await fn();
      await writeFile(file, JSON.stringify(done));
    }
    await step(name, 'done', describe(done[name]));
    return done[name];
  };
}

/** Put this run's files (from `dir`) into a copy of the shared Remotion bundle, for use as a render or a still. */
export async function makeBundle(dir, files) {
  if (!existsSync(path.join(BUNDLE, 'index.html'))) throw new Stop('The video bundle is not built. Run: npm run build:bundle -w maker');
  const bundle = path.join(dir, 'bundle');
  await rm(bundle, { recursive: true, force: true });
  await cp(BUNDLE, bundle, { recursive: true });
  await mkdir(path.join(bundle, 'public/job'), { recursive: true });
  for (const f of files) await cp(path.join(dir, f), path.join(bundle, 'public/job', path.basename(f)));
  return bundle;
}

/** One frame of a composition as a base64 JPEG, drawn by headless Chrome from a bundle with `files` in it. */
export async function drawStill(dir, files, composition, name, signal) {
  const out = path.join(dir, name);
  if (!existsSync(out)) {
    const bundle = await makeBundle(dir, files);
    await run(process.execPath, [path.join(import.meta.dirname, '../still.js'), bundle, composition, out], { signal, timeoutMs: 5 * 60_000 });
  }
  return (await readFile(out)).toString('base64');
}

export async function sendBundle(task, dir, files, signal) {
  const bundle = await makeBundle(dir, files);
  const archive = path.join(dir, 'bundle.tar.gz');
  await run('tar', ['-czf', archive, '-C', bundle, '.'], { signal, env: { COPYFILE_DISABLE: '1' } });
  await uploadBundle(task.id, archive);
  await rm(bundle, { recursive: true, force: true });
  await rm(archive, { force: true });
}
