import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createEditLog, createRegistry, render } from '@sealpixel/core';
import { checkPluginParity, fuzzPlugin } from '@sealpixel/plugin-testing';
import { defaultPlugins } from '@sealpixel/plugins';
import { loadSealpixelWasm } from '@sealpixel/wasm';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type InvertSetOp, invertJs, invertJsPlugin, invertWasmPlugin } from '../src/index.js';

const png = new Uint8Array(
  readFileSync(
    join(import.meta.dirname, '..', '..', '..', '..', 'fixtures', 'images', 'landscape-120x80.png'),
  ),
);
const source = { id: 'landscape', width: 120, height: 80 };

describe('acme.invert', () => {
  it('the JavaScript and WebAssembly kernels produce identical bytes', async () => {
    const wasm = await loadSealpixelWasm();
    for (const strength of [1, 0.5, 0.13]) {
      const js = createRegistry([...defaultPlugins, invertJsPlugin]);
      const rs = createRegistry([...defaultPlugins, invertWasmPlugin]);
      const log = {
        ...createEditLog(source, js),
        ops: [{ type: 'acme.invert.set', id: 'a', strength } as InvertSetOp],
      };
      const a = await render(png, log, { output: { format: 'image/png' }, registry: js, wasm });
      const b = await render(png, log, { output: { format: 'image/png' }, registry: rs, wasm });
      expect(b.hash, `strength ${strength}`).toBe(a.hash);
      const plain = await render(png, createEditLog(source, js), {
        output: { format: 'image/png' },
        registry: js,
        wasm,
      });
      expect(a.hash).not.toBe(plain.hash);
    }
  });

  it('matches the pinned goldens for both kernels', async () => {
    const cases = [0.25, 1].map((strength) => ({
      id: `invert-${strength}`,
      image: png,
      ops: [{ type: 'acme.invert.set', id: 'a', strength } as InvertSetOp],
    }));
    const js = await checkPluginParity({
      plugin: invertJsPlugin,
      cases,
      goldens: join(import.meta.dirname, 'goldens.json'),
    });
    const rs = await checkPluginParity({
      plugin: invertWasmPlugin,
      cases,
      goldens: join(import.meta.dirname, 'goldens.json'),
    });
    expect(rs.map((r) => r.hash)).toEqual(js.map((r) => r.hash));
  });

  it('survives fuzzing', async () => {
    await fuzzPlugin({
      plugin: invertJsPlugin,
      image: png,
      ops: fc.record({
        type: fc.constant('acme.invert.set' as const),
        id: fc.uuid(),
        strength: fc.double({ min: 0, max: 1, noNaN: true }),
      }) as fc.Arbitrary<InvertSetOp>,
      runs: 10,
    });
  }, 60_000);

  it('full inversion is exact and strength 0 is identity', () => {
    const img = { width: 2, height: 1, data: new Uint8Array([0, 100, 255, 255, 10, 20, 30, 40]) };
    expect(Array.from(invertJs(img, { strength: 1 }).data)).toEqual([
      255, 155, 0, 255, 245, 235, 225, 40,
    ]);
    expect(Array.from(invertJs(img, { strength: 0 }).data)).toEqual(Array.from(img.data));
  });
});
