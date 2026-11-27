// Renders the shared fixture log on the original with @sealpixel/render and
// prints the hash. Compare it with the file name the browser starters download.
import { readFile } from 'node:fs/promises';
import { DEFAULT_FONT, defaultPlugins } from '@sealpixel/plugins';
import { createRenderer } from '@sealpixel/render';

// The renderer loads no font or image. The host reads the bytes and passes
// them. DEFAULT_FONT.url points at the font inside the installed plugin.
const font = new Uint8Array(await readFile(new URL(DEFAULT_FONT.url)));

// Once per process. A server keeps this renderer and calls render() per request.
const renderer = createRenderer({
  plugins: defaultPlugins,
  assets: [{ id: DEFAULT_FONT.id, bytes: font }],
});

const original = new Uint8Array(
  await readFile(new URL('../public/landscape.png', import.meta.url)),
);
// What the editor's getEditLog() returns: the log and the index of the last op to render.
const editLog = {
  version: 1,
  source: { id: 'landscape', width: 120, height: 80 },
  plugins: { finetune: 1, filter: 1 },
  ops: [
    { type: 'finetune.set', id: 'shared-1', params: { contrast: 0.2, saturation: 0.3 } },
    { type: 'filter.set', id: 'shared-2', preset: 'warm', strength: 0.6 },
  ],
};
const index = editLog.ops.length;

const result = await renderer.render({
  original,
  editLog,
  upTo: index,
  output: { format: 'image/png' },
});
console.log(
  `${result.width}x${result.height} ${result.bytes.byteLength} bytes sha256 ${result.hash}`,
);
console.log(
  `The browser starters download landscape-${result.hash.slice(0, 8)}.png for the same log.`,
);
