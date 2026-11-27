import { compile, render } from '@sealpixel/core';
import { loadSealpixelWasm } from '@sealpixel/wasm';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { editLogArbitrary, invalidOpArbitrary } from '../src/arbitraries.js';
import { defaultRegistry } from '../src/registry.js';

const runs = Number(process.env['FUZZ_RUNS'] ?? 100);
const source = { id: 'fuzz', width: 24, height: 16 };
const logs = editLogArbitrary(source, defaultRegistry.pluginVersions());

const wasmPromise = loadSealpixelWasm();
async function fixture() {
  const wasm = await wasmPromise;
  const data = new Uint8Array(24 * 16 * 4);
  for (let i = 0; i < data.length; i += 4)
    data.set([(i * 3) & 255, (i * 7) & 255, (i * 11) & 255, i % 5 === 0 ? 120 : 255], i);
  return { wasm, png: wasm.encode({ width: 24, height: 16, data }, '{"format":"png"}') };
}

describe(`edit log fuzzing (${runs} runs)`, () => {
  it('valid logs survive a JSON round trip through parseEditLog', () => {
    fc.assert(
      fc.property(logs, (log) => {
        const parsed = defaultRegistry.parseEditLog(JSON.parse(JSON.stringify(log)));
        expect(parsed.ops).toHaveLength(log.ops.length);
        expect(JSON.parse(JSON.stringify(parsed))).toEqual(JSON.parse(JSON.stringify(log)));
      }),
      { numRuns: runs },
    );
  });

  it('invalid ops are rejected', () => {
    fc.assert(
      fc.property(invalidOpArbitrary, (op) => {
        const result = defaultRegistry.safeParseEditLog({
          ...(source && { version: 1, source, plugins: {}, ops: [op] }),
        });
        expect(result.ok).toBe(false);
      }),
      { numRuns: Math.min(runs, 50) },
    );
  });

  it('compile is total and prefix-consistent', () => {
    fc.assert(
      fc.property(logs, (log) => {
        for (let i = 0; i <= log.ops.length; i++) {
          expect(compile(log, defaultRegistry, i)).toEqual(
            compile({ ...log, ops: log.ops.slice(0, i) }, defaultRegistry),
          );
        }
      }),
      { numRuns: runs },
    );
  });

  it('render never throws, is idempotent, and upTo equals the sliced log', async () => {
    const { wasm, png } = await fixture();
    await fc.assert(
      fc.asyncProperty(logs, async (log) => {
        const opts = { output: { format: 'image/png' as const }, registry: defaultRegistry, wasm };
        const a = await render(png, log, opts);
        const b = await render(png, log, opts);
        expect(a.hash).toBe(b.hash);
        expect(a.width).toBeGreaterThan(0);
        const i = Math.floor(log.ops.length / 2);
        const sliced = await render(png, { ...log, ops: log.ops.slice(0, i) }, opts);
        const upTo = await render(png, log, { ...opts, upTo: i });
        expect(upTo.hash).toBe(sliced.hash);
      }),
      { numRuns: Math.max(10, Math.floor(runs / 4)) },
    );
  }, 120_000);
});
