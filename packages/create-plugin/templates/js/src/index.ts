import type { OperationBase, RgbaBuffer } from '@sealpixel/core';
import { defineOperation, definePlugin } from '@sealpixel/plugin-sdk';
import { z } from 'zod';

/** Your plugin's slice of the document. */
export interface Doc {
  amount: number;
}

export interface SetOp extends OperationBase<'__PLUGIN_ID__.set'> {
  amount: number;
}

declare module '@sealpixel/core' {
  interface OperationRegistry {
    '__PLUGIN_ID__.set': SetOp;
  }
  interface DocumentRegistry {
    // biome-ignore format: the quotes keep the key valid once the scaffolder puts in an id with a dot or a hyphen
    '__PLUGIN_ID__': Doc;
  }
}

export const setOp = defineOperation<Doc, SetOp>({
  type: '__PLUGIN_ID__.set',
  schema: z
    .object({
      type: z.literal('__PLUGIN_ID__.set'),
      id: z.string().min(1),
      at: z.number().optional(),
      amount: z.number().min(0).max(1),
    })
    .strict(),
  reduce: (_slice, op) => ({ amount: op.amount }),
});

// JS-ONLY-START
/**
 * The kernel. Integer math only: every JavaScript engine must produce the same
 * bytes, and so must the server. This example darkens by `amount`.
 */
export function kernel(image: RgbaBuffer, params: { amount?: number }): RgbaBuffer {
  const k = Math.floor((1 - Math.min(1, Math.max(0, params.amount ?? 0))) * 256);
  const data = new Uint8Array(image.data);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = ((data[i] as number) * k) >> 8;
    data[i + 1] = ((data[i + 1] as number) * k) >> 8;
    data[i + 2] = ((data[i + 2] as number) * k) >> 8;
  }
  return { width: image.width, height: image.height, data };
}
// JS-ONLY-END

export const plugin = definePlugin({
  id: '__PLUGIN_ID__',
  version: 1,
  operations: [setOp],
  initialDocument: { amount: 0 } as Doc,
  /** Where the stage runs: 100 colour, 200 redact, 300 annotate, 400 crop, 500 sticker, 600 frame, 700 watermark, 800 resize. */
  stage: { name: '__PLUGIN_ID__', order: __PLUGIN_STAGE_ORDER__ },
  toPlan: (doc) => (doc.amount === 0 ? null : { amount: doc.amount }),
  // JS-ONLY-START
  // biome-ignore lint/suspicious/noDuplicateObjectKeys: the scaffolder keeps exactly one kernel block
  kernel: { kind: 'js', run: (image, params) => kernel(image, params as { amount?: number }) },
  // JS-ONLY-END
  // WASM-ONLY-START
  kernel: {
    kind: 'wasm',
    module: async () => {
      const url = new URL('./kernel.wasm', import.meta.url);
      if (url.protocol === 'file:') {
        const { readFile } = await import('node:fs/promises');
        return WebAssembly.compile(await readFile(url));
      }
      return WebAssembly.compileStreaming(fetch(url));
    },
  },
  // WASM-ONLY-END
  tool: () => import('./tool.js').then((m) => m.tool),
});
