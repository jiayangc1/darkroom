// node still.js BUNDLE COMPOSITION OUT.jpeg : one frame of a composition. Its own process, so Chrome's memory goes away after.
import { ensureBrowser, renderStill, selectComposition } from '@remotion/renderer';

const [serveUrl, id, output] = process.argv.slice(2);
await ensureBrowser();
const composition = await selectComposition({ serveUrl, id });
await renderStill({ serveUrl, composition, output, imageFormat: 'jpeg', jpegQuality: 90 });
