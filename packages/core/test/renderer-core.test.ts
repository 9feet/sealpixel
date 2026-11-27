import { loadSealpixelWasm, type RgbaBuffer } from '@sealpixel/wasm';
import { describe, expect, it } from 'vitest';
import { createEditLog } from '../src/index.js';
import type { SealpixelPlugin } from '../src/plugin.js';
import { RendererCore } from '../src/renderer-core.js';

const wasmPromise = loadSealpixelWasm();

describe('RendererCore preview cache', () => {
  it('does not keep the output of an image that a load replaced during a render', async () => {
    const wasm = await wasmPromise;
    let release: () => void = () => {};
    let gate: Promise<void> | null = new Promise<void>((resolve) => {
      release = resolve;
    });
    let entered: () => void = () => {};
    const kernelEntered = new Promise<void>((resolve) => {
      entered = resolve;
    });
    // A JS kernel that returns its input. The first run waits for the gate.
    const passThrough: SealpixelPlugin<'test.pass', Record<string, never>> = {
      id: 'test.pass',
      version: 1,
      operations: [],
      initialDocument: {},
      stage: { name: 'test.pass', order: 150 },
      toPlan: () => ({}),
      kernel: {
        kind: 'js',
        run: async (image: RgbaBuffer) => {
          entered();
          if (gate) await gate;
          return { width: image.width, height: image.height, data: new Uint8Array(image.data) };
        },
      },
    };
    const core = new RendererCore(wasm, {
      plugins: [passThrough],
      maxClientMegapixels: 16,
      workingCopyMaxSide: 2048,
    });
    const png = (value: number) =>
      wasm.encode(
        { width: 4, height: 3, data: new Uint8Array(4 * 3 * 4).fill(value) },
        '{"format":"png"}',
      );

    const a = core.load(png(10), 'a');
    const first = core.render({ log: createEditLog(a.descriptor), target: 'workingCopy' });
    await kernelEntered;
    // A new image of the same size arrives while the kernel still works on `a`.
    const b = core.load(png(200), 'b');
    const gateWas = gate;
    gate = null;
    release();
    await gateWas;
    await first;

    const second = await core.render({ log: createEditLog(b.descriptor), target: 'workingCopy' });
    expect(Array.from(second.data.slice(0, 4))).toEqual([200, 200, 200, 200]);
  });
});
