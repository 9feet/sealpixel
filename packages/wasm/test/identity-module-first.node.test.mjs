// The glue initialises once per process, so each load order has its own file.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadSealpixelWasm } from '../dist/index.node.js';
import { IDENTITY_PLAN, rejectionName, variantBinary } from './shared.mjs';

const shippedPath = fileURLToPath(
  new URL('../dist/generated/sealpixel_core_bg.wasm', import.meta.url),
);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('node: the default load after a load with other bytes fails', async () => {
  const variant = variantBinary(await readFile(shippedPath));
  const wasm = await loadSealpixelWasm({ module: variant });
  assert.equal(wasm.identity().binarySha256, sha256(variant));
  const image = { width: 2, height: 1, data: new Uint8Array(8) };
  assert.equal(wasm.renderRgba(image, IDENTITY_PLAN).width, 2);

  assert.equal(await rejectionName(loadSealpixelWasm()), 'SOURCE_MISMATCH');
  assert.equal(await rejectionName(loadSealpixelWasm({ module: shippedPath })), 'SOURCE_MISMATCH');

  // The same bytes load again and name the binary that runs.
  const again = await loadSealpixelWasm({ module: new Uint8Array(variant) });
  assert.equal(again.identity().binarySha256, sha256(variant));
});
