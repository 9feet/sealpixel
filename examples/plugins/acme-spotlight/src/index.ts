import type { OperationBase, RgbaBuffer } from '@sealpixel/core';
import { defineOperation, definePlugin } from '@sealpixel/plugin-sdk';
import { z } from 'zod';

export interface SpotlightDoc {
  /** Ellipse centre and radii in normalised image space; `dim` 0..1 darkens the outside. */
  spot: { cx: number; cy: number; rx: number; ry: number; dim: number } | null;
}
export interface SpotlightSetOp extends OperationBase<'acme.spotlight.set'> {
  cx?: number | undefined;
  cy?: number | undefined;
  rx?: number | undefined;
  ry?: number | undefined;
  dim?: number | undefined;
}
export type SpotlightClearOp = OperationBase<'acme.spotlight.clear'>;

declare module '@sealpixel/core' {
  interface OperationRegistry {
    'acme.spotlight.set': SpotlightSetOp;
    'acme.spotlight.clear': SpotlightClearOp;
  }
  interface DocumentRegistry {
    'acme.spotlight': SpotlightDoc;
  }
}

const unit = z.number().min(0).max(1);
export const DEFAULT_SPOT = { cx: 0.5, cy: 0.5, rx: 0.3, ry: 0.3, dim: 0.7 };

export const spotlightSet = defineOperation<SpotlightDoc, SpotlightSetOp>({
  type: 'acme.spotlight.set',
  schema: z
    .object({
      type: z.literal('acme.spotlight.set'),
      id: z.string().min(1),
      at: z.number().optional(),
      cx: unit.optional(),
      cy: unit.optional(),
      rx: z.number().gt(0).max(2).optional(),
      ry: z.number().gt(0).max(2).optional(),
      dim: unit.optional(),
    })
    .strict(),
  reduce: (slice, op) => ({
    spot: {
      ...(slice.spot ?? DEFAULT_SPOT),
      ...Object.fromEntries(
        Object.entries(op).filter(
          ([k, v]) => ['cx', 'cy', 'rx', 'ry', 'dim'].includes(k) && v !== undefined,
        ),
      ),
    },
  }),
});
export const spotlightClear = defineOperation<SpotlightDoc, SpotlightClearOp>({
  type: 'acme.spotlight.clear',
  schema: z
    .object({
      type: z.literal('acme.spotlight.clear'),
      id: z.string().min(1),
      at: z.number().optional(),
    })
    .strict(),
  reduce: () => ({ spot: null }),
});

/**
 * Darkens pixels outside the ellipse with a soft 8% edge. Integer arithmetic
 * only, so every JavaScript engine produces the same bytes.
 */
export function spotlight(
  image: RgbaBuffer,
  params: { cx: number; cy: number; rx: number; ry: number; dim: number },
): RgbaBuffer {
  const { width, height } = image;
  const data = new Uint8Array(image.data);
  // Fixed-point (16.16) ellipse test: ((x-cx)/rx)^2 + ((y-cy)/ry)^2 <= 1.
  const cx = Math.round(params.cx * width * 65536);
  const cy = Math.round(params.cy * height * 65536);
  const rx = Math.max(1, Math.round(params.rx * width * 65536));
  const ry = Math.max(1, Math.round(params.ry * height * 65536));
  const keep = Math.round((1 - params.dim) * 256); // multiplier outside, 0..256
  const edge = 0.08;
  for (let y = 0; y < height; y++) {
    const dy = (y * 65536 + 32768 - cy) / ry;
    for (let x = 0; x < width; x++) {
      const dx = (x * 65536 + 32768 - cx) / rx;
      const d = dx * dx + dy * dy; // 1 at the ellipse edge
      if (d <= 1) continue;
      // t in 0..1 across the soft edge, quantised to 1/256 steps.
      const t = d >= (1 + edge) * (1 + edge) ? 256 : Math.floor(((Math.sqrt(d) - 1) / edge) * 256);
      const m = (256 * (256 - t) + keep * t) >> 8;
      const i = (y * width + x) * 4;
      data[i] = ((data[i] as number) * m) >> 8;
      data[i + 1] = ((data[i + 1] as number) * m) >> 8;
      data[i + 2] = ((data[i + 2] as number) * m) >> 8;
    }
  }
  return { width, height, data };
}

export const spotlightPlugin = definePlugin({
  id: 'acme.spotlight',
  version: 1,
  operations: [spotlightSet, spotlightClear],
  initialDocument: { spot: null } as SpotlightDoc,
  stage: { name: 'acme.spotlight', order: 160 },
  toPlan: (doc) => (doc.spot ? { ...doc.spot } : null),
  kernel: {
    kind: 'js',
    run: (image, params) => spotlight(image, params as SpotlightDoc['spot'] & object),
  },
  tool: () => import('./tool.js').then((m) => m.spotlightTool),
});
