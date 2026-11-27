// Fails when a built wasm exceeds the byte budgets in wasm-budget.json: the
// core, and the signing module beside it.
import { readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const budgets = JSON.parse(readFileSync(join(root, 'wasm-budget.json'), 'utf8'));
const binaries = [
  ['wasm', join(root, 'packages/wasm/src/generated/sealpixel_core_bg.wasm'), budgets],
  [
    'c2pa-sign',
    join(root, 'packages/c2pa-sign/src/generated/sealpixel_c2pa_sign_bg.wasm'),
    budgets.c2paSign,
  ],
];
let over = false;
for (const [name, path, budget] of binaries) {
  const raw = statSync(path).size;
  const brotli = brotliCompressSync(readFileSync(path), {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
  }).length;
  console.log(
    `${name} size: ${raw} bytes raw (budget ${budget.rawBytes}), ${brotli} bytes brotli (budget ${budget.brotliBytes})`,
  );
  if (raw > budget.rawBytes || brotli > budget.brotliBytes) over = true;
}
if (over) {
  console.error('wasm size budget exceeded');
  process.exit(1);
}
