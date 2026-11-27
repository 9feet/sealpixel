import type { OperationBase, RgbaBuffer } from '@sealpixel/core';
import { defineOperation, definePlugin } from '@sealpixel/plugin-sdk';
import { z } from 'zod';

export interface InvertDoc {
  /** 0 disables the effect. */
  strength: number;
}
export interface InvertSetOp extends OperationBase<'acme.invert.set'> {
  strength: number;
}

declare module '@sealpixel/core' {
  interface OperationRegistry {
    'acme.invert.set': InvertSetOp;
  }
  interface DocumentRegistry {
    'acme.invert': InvertDoc;
  }
}

export const invertSet = defineOperation<InvertDoc, InvertSetOp>({
  type: 'acme.invert.set',
  schema: z
    .object({
      type: z.literal('acme.invert.set'),
      id: z.string().min(1),
      at: z.number().optional(),
      strength: z.number().min(0).max(1),
    })
    .strict(),
  reduce: (_slice, op) => ({ strength: op.strength }),
});

/**
 * `rgb = lerp(rgb, 255 - rgb, strength)` in integer math, identical to the
 * Rust kernel in `kernel/src/lib.rs`. Deterministic on every engine.
 */
export function invertJs(image: RgbaBuffer, params: { strength?: number }): RgbaBuffer {
  const k = Math.floor(Math.min(1, Math.max(0, params.strength ?? 1)) * 256);
  const data = new Uint8Array(image.data);
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const v = data[i + c] as number;
      data[i + c] = (v * (256 - k) + (255 - v) * k + 128) >> 8;
    }
  }
  return { width: image.width, height: image.height, data };
}

const shared = {
  id: 'acme.invert' as const,
  version: 1,
  operations: [invertSet],
  initialDocument: { strength: 0 } as InvertDoc,
  stage: { name: 'acme.invert', order: 150 },
  toPlan: (doc: InvertDoc) => (doc.strength === 0 ? null : { strength: doc.strength }),
  tool: () => import('./tool.js').then((m) => m.invertTool),
};

/** JavaScript kernel variant. */
export const invertJsPlugin = definePlugin({
  ...shared,
  kernel: { kind: 'js', run: (image, params) => invertJs(image, params as { strength?: number }) },
});

/** WebAssembly kernel variant. `loadModule` fetches or reads `kernel.wasm`. */
export function createInvertWasmPlugin(loadModule: () => Promise<WebAssembly.Module>) {
  return definePlugin({ ...shared, kernel: { kind: 'wasm', module: loadModule } });
}

/** WASM variant resolving `kernel.wasm` next to this module (bundlers emit it as an asset). */
export const invertWasmPlugin = createInvertWasmPlugin(async () => {
  const url = new URL('./kernel.wasm', import.meta.url);
  if (url.protocol === 'file:') {
    const { readFile } = await import('node:fs/promises');
    return WebAssembly.compile(await readFile(url));
  }
  return WebAssembly.compileStreaming(fetch(url));
});
