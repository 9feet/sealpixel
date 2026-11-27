import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadSealpixelWasm } from '../dist/index.node.js';
import { assetsAfterFailedRender, expectCode, smoke } from './shared.mjs';

test('node: decode, render, encode round trip', async () => {
  const hash = await smoke(loadSealpixelWasm, assert.deepEqual);
  assert.match(hash, /^[0-9a-f]{64}$/);
});

test('node: errors carry stable codes', async () => {
  const wasm = await loadSealpixelWasm();
  expectCode(() => wasm.decode(new Uint8Array([1, 2, 3])), 'UNSUPPORTED_FORMAT', assert.equal);
  expectCode(
    () => wasm.renderRgba({ width: 1, height: 1, data: new Uint8Array(4) }, '{}'),
    'INVALID_PLAN',
    assert.equal,
  );
  // A buffer with its sides swapped against the plan's source.
  expectCode(
    () =>
      wasm.renderRgba(
        { width: 1, height: 2, data: new Uint8Array(8) },
        '{"version":1,"source":{"width":2,"height":1},"bufferScale":1,"stages":[]}',
      ),
    'SOURCE_MISMATCH',
    assert.equal,
  );
});

test('node: a failed render leaves the asset table usable', async () => {
  await assetsAfterFailedRender(loadSealpixelWasm, assert.equal);
});
