import type { Color, OperationBase } from '@sealpixel/core';
import {
  ColorSchema,
  colorFromHex,
  defineOperation,
  definePlugin,
  HexColorSchema,
  inPalette,
  operationBaseShape,
} from '@sealpixel/plugin-sdk';
import { z } from 'zod';

export interface FillDoc {
  /** sRGB 0..1 with alpha, or null for transparent. */
  color: Color | null;
}

export interface FillSetOp extends OperationBase<'fill.set'> {
  color: Color | null;
}

declare module '@sealpixel/core' {
  interface OperationRegistry {
    'fill.set': FillSetOp;
  }
  interface DocumentRegistry {
    fill: FillDoc;
  }
}

export { ColorSchema };

export const fillSet = defineOperation<FillDoc, FillSetOp>({
  type: 'fill.set',
  schema: z
    .object({
      type: z.literal('fill.set'),
      ...operationBaseShape,
      color: ColorSchema.nullable(),
    })
    .strict(),
  reduce: (_slice, op) => ({ color: op.color }),
});

/**
 * Contributes the `fill` parameter to the crop stage. Ordered after the crop
 * plugin so the merged stage carries both geometry and fill.
 */
const hex = HexColorSchema;
export const FillOptionsSchema = z
  .object({ palette: z.array(hex), default: hex.nullable(), enforce: z.boolean() })
  .strict()
  // With enforce, the initial op built from the default must pass validate.
  .refine(
    (o) =>
      !o.enforce ||
      o.palette.length === 0 ||
      o.default === null ||
      inPalette(o.palette, fillColorFromHex(o.default)),
    { path: ['default'], message: 'must be in palette with enforce' },
  );

/**
 * `palette`: hex swatches offered (empty shows the free picker only).
 * `default`: colour applied on load, or null for transparent.
 * `enforce`: reject colours outside the palette.
 */
export type FillOptions = z.infer<typeof FillOptionsSchema>;
export const FILL_DEFAULT_OPTIONS: FillOptions = {
  palette: [],
  default: null,
  enforce: false,
};

/** `#rrggbb` or `#rrggbbaa` → 0..1 colour. The same as `colorFromHex` of the plugin SDK. */
export const fillColorFromHex: (h: string) => Color = colorFromHex;

export const fillPlugin = definePlugin({
  id: 'fill',
  version: 1,
  operations: [fillSet],
  initialDocument: { color: null } as FillDoc,
  stage: { name: 'crop', order: 410 },
  toPlan: (doc) => (doc.color === null ? null : { fill: doc.color }),
  kernel: { kind: 'core' },
  options: {
    schema: FillOptionsSchema,
    defaults: FILL_DEFAULT_OPTIONS,
    describe: {
      palette: 'Hex swatches offered; empty shows the free picker only.',
      default: 'Colour applied on load, or null for transparent.',
      enforce: 'Reject colours outside the palette.',
    },
  },
  initialOps: ({ options }) =>
    options.default === null
      ? []
      : [{ type: 'fill.set', color: fillColorFromHex(options.default) } as Omit<FillSetOp, 'id'>],
  validate: (op, { options }) => {
    if (op.type !== 'fill.set' || !options.enforce || options.palette.length === 0) return null;
    const c = (op as FillSetOp).color;
    if (c === null) return null;
    return inPalette(options.palette, c) ? null : 'colour is not in the palette';
  },
});
