// Runtime smoke shared by the Deno and Bun tests: render two edit-log goldens
// through the built package and compare with the recorded hashes. The text
// golden needs the font, which the host passes as bytes.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultPlugins } from '@sealpixel/plugins';
import { createRenderer } from '../dist/index.js';

const fixtures = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'fixtures');

export async function smoke() {
  const goldens = JSON.parse(await readFile(join(fixtures, 'goldens.json'), 'utf8'));
  const font = new Uint8Array(await readFile(join(fixtures, 'assets', 'Roboto-Regular.ttf')));
  const renderer = createRenderer({
    plugins: defaultPlugins,
    assets: [{ id: 'font.roboto', bytes: font }],
  });
  const out = [];
  for (const id of ['ops/full-pipeline', 'ops/annotate-text-roboto']) {
    const c = goldens.cases.find((x) => x.id === id);
    const original = new Uint8Array(await readFile(join(fixtures, 'images', c.image)));
    const result = await renderer.render({ original, editLog: c.log, output: c.output });
    out.push({ id, hash: result.hash, expected: c.hash });
  }
  return out;
}
