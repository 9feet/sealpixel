import type { EditLog } from '@sealpixel/core';
import { defaultPlugins } from '@sealpixel/plugins';
import { loadSealpixelWasm } from '@sealpixel/wasm';
import { describe, expect, it } from 'vitest';
import { createRenderer } from '../src/index.js';

const wasm = await loadSealpixelWasm();
const renderer = createRenderer({ plugins: defaultPlugins });

// A flat grey source, so any difference in the output comes from the vignette.
const width = 80;
const height = 40;
const original = wasm.encode(
  { width, height, data: new Uint8Array(width * height * 4).fill(200) },
  JSON.stringify({ format: 'png' }),
);
const plugins = Object.fromEntries(defaultPlugins.map((p) => [p.id, p.version]));

async function renderPixels(ops: unknown[]) {
  const editLog = {
    version: 1,
    source: { id: 'grey', width, height, hash: wasm.sha256Hex(original) },
    plugins,
    ops,
  } as unknown as EditLog;
  const result = await renderer.render({ original, editLog, output: { format: 'image/png' } });
  return wasm.decode(result.bytes);
}

describe('colour runs after crop', () => {
  // #109: the vignette used to be centred on the uncropped source.
  it('centres the vignette on the output frame of a crop', async () => {
    const out = await renderPixels([
      { type: 'finetune.set', id: 'a', params: { vignette: 1 } },
      { type: 'crop.set', id: 'b', rect: { x: 0, y: 0, width: 0.5, height: 1 } },
    ]);
    expect([out.width, out.height]).toEqual([40, 40]);
    const at = (x: number, y: number) => out.data[(y * out.width + x) * 4] as number;
    for (let y = 0; y < out.height; y++) {
      for (let x = 0; x < out.width; x++) {
        expect(at(x, y), `mirror of ${x},${y}`).toBe(at(out.width - 1 - x, y));
      }
    }
    expect(at(20, 20)).toBe(200);
    expect(at(0, 0)).toBeLessThan(100);
    expect(at(39, 0)).toBeLessThan(100);
  });
});
