// Bundles harness.ts for the browser with esbuild. Idempotent: same input, same output.

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const common = {
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  conditions: ['browser'],
  // The wasm binary is fetched at runtime from its published location.
  // Node-only dynamic imports inside plugins never run in browsers; keep them external.
  external: ['*.wasm', 'node:*'],
  logLevel: 'warning',
};
await build({
  ...common,
  entryPoints: [join(here, 'harness.ts')],
  outfile: join(here, 'harness.js'),
});
await build({
  ...common,
  entryPoints: [join(here, 'worker-harness.ts')],
  outfile: join(here, 'worker-harness.js'),
});
await build({
  ...common,
  entryPoints: [join(here, 'worker-entry.ts')],
  outfile: join(here, 'worker.js'),
});
console.log('parity harness: bundled');
