import { expect, test } from 'bun:test';
import { loadSealpixelWasm } from '../dist/index.node.js';
import { assetsAfterFailedRender, expectCode, smoke } from './shared.mjs';

const assertEqual = (actual: unknown, expected: unknown) => expect(actual).toEqual(expected);

test('bun: decode, render, encode round trip', async () => {
  const hash = await smoke(loadSealpixelWasm, assertEqual);
  expect(hash).toMatch(/^[0-9a-f]{64}$/);
});

test('bun: errors carry stable codes', async () => {
  const wasm = await loadSealpixelWasm();
  expectCode(() => wasm.decode(new Uint8Array([1, 2, 3])), 'UNSUPPORTED_FORMAT', assertEqual);
});

test('bun: a failed render leaves the asset table usable', async () => {
  await assetsAfterFailedRender(loadSealpixelWasm, assertEqual);
});
