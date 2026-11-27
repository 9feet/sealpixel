import { join } from 'node:path';
import { checkPluginParity, fuzzPlugin } from '@sealpixel/plugin-testing';
import { loadSealpixelWasm } from '@sealpixel/wasm';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { plugin, type SetOp } from '../src/index.js';

/** A small deterministic test image, built with the core encoder. */
async function fixture(): Promise<Uint8Array> {
  const wasm = await loadSealpixelWasm();
  const data = new Uint8Array(32 * 24 * 4);
  for (let i = 0; i < data.length; i += 4)
    data.set([(i * 3) & 255, (i * 7) & 255, (i * 11) & 255, 255], i);
  return wasm.encode({ width: 32, height: 24, data }, '{"format":"png"}');
}

describe('__PLUGIN_ID__', () => {
  it('renders the pinned goldens (run test:update-goldens after intentional changes)', async () => {
    const image = await fixture();
    const results = await checkPluginParity({
      plugin,
      goldens: join(import.meta.dirname, 'goldens.json'),
      cases: [0.3, 1].map((amount) => ({
        id: `amount-${amount}`,
        image,
        ops: [{ type: '__PLUGIN_ID__.set', id: 'a', amount } as SetOp],
      })),
    });
    expect(results.every((r) => r.ok)).toBe(true);
  });

  it('survives fuzzing', async () => {
    await fuzzPlugin({
      plugin,
      image: await fixture(),
      ops: fc.record({
        type: fc.constant('__PLUGIN_ID__.set' as const),
        id: fc.uuid(),
        amount: fc.double({ min: 0, max: 1, noNaN: true }),
      }) as fc.Arbitrary<SetOp>,
      runs: 10,
    });
  }, 60_000);
});
