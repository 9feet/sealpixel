// The glue initialises once per process, so each load order has its own file.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadSealpixelWasm } from '../dist/index.node.js';
import { rejectionName, variantBinary } from './shared.mjs';

const shippedPath = fileURLToPath(
  new URL('../dist/generated/sealpixel_core_bg.wasm', import.meta.url),
);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('node: a load with other bytes after the default load fails', async () => {
  const shipped = await readFile(shippedPath);
  const wasm = await loadSealpixelWasm();
  assert.equal(wasm.identity().binarySha256, sha256(shipped));

  const variant = variantBinary(shipped);
  assert.equal(await rejectionName(loadSealpixelWasm({ module: variant })), 'SOURCE_MISMATCH');

  // The same binary, as bytes or as a path, loads and names the shipped binary.
  for (const module of [new Uint8Array(shipped), shippedPath]) {
    const again = await loadSealpixelWasm({ module });
    assert.equal(again.identity().binarySha256, sha256(shipped));
  }
});
