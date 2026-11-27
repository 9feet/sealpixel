import { assertEquals, assertMatch } from 'jsr:@std/assert@1';
import { loadSealpixelWasm } from '../dist/index.node.js';
import { assetsAfterFailedRender, expectCode, smoke } from './shared.mjs';

Deno.test('deno: decode, render, encode round trip', async () => {
  const hash = await smoke(loadSealpixelWasm, assertEquals);
  assertMatch(hash, /^[0-9a-f]{64}$/);
});

Deno.test('deno: errors carry stable codes', async () => {
  const wasm = await loadSealpixelWasm();
  expectCode(() => wasm.decode(new Uint8Array([1, 2, 3])), 'UNSUPPORTED_FORMAT', assertEquals);
});

Deno.test('deno: a failed render leaves the asset table usable', async () => {
  await assetsAfterFailedRender(loadSealpixelWasm, assertEquals);
});
