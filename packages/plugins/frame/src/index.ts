import type { Color, OperationBase, SourcePx } from '@sealpixel/core';
import {
  ColorSchema,
  colorFromHex,
  defineOperation,
  definePlugin,
  HexColorSchema,
  inPalette,
  operationBaseShape,
  requireInRange,
  withinRange,
} from '@sealpixel/plugin-sdk';
import { z } from 'zod';

export type FrameStyle = 'solid' | 'inset' | 'polaroid';

export interface FrameDoc {
  frame: { style: FrameStyle; color: Color; thickness: SourcePx; radius: SourcePx } | null;
}

export interface FrameSetOp extends OperationBase<'frame.set'> {
  style?: FrameStyle | undefined;
  color?: Color | undefined;
  thickness?: SourcePx | undefined;
  radius?: SourcePx | undefined;
}
export type FrameClearOp = OperationBase<'frame.clear'>;

declare module '@sealpixel/core' {
  interface OperationRegistry {
    'frame.set': FrameSetOp;
    'frame.clear': FrameClearOp;
  }
  interface DocumentRegistry {
    frame: FrameDoc;
  }
}

const px = z.number().finite().min(0).max(4096);
const base = operationBaseShape;

export const DEFAULT_FRAME = {
  style: 'solid' as FrameStyle,
  color: [1, 1, 1, 1] as Color,
  thickness: 24,
  radius: 0,
};

export const frameSet = defineOperation<FrameDoc, FrameSetOp>({
  type: 'frame.set',
  schema: z
    .object({
      type: z.literal('frame.set'),
      ...base,
      style: z.enum(['solid', 'inset', 'polaroid']).optional(),
      color: ColorSchema.optional(),
      thickness: px.optional(),
      radius: px.optional(),
    })
    .strict(),
  reduce: (slice, op) => {
    const prev = slice.frame ?? DEFAULT_FRAME;
    return {
      frame: {
        style: op.style ?? prev.style,
        color: op.color ?? prev.color,
        thickness: op.thickness ?? prev.thickness,
        radius: op.radius ?? prev.radius,
      },
    };
  },
});
export const frameClear = defineOperation<FrameDoc, FrameClearOp>({
  type: 'frame.clear',
  schema: z.object({ type: z.literal('frame.clear'), ...base }).strict(),
  reduce: () => ({ frame: null }),
});

const hex = HexColorSchema;
const range = z
  .object({ min: px, max: px, step: z.number().positive() })
  .strict()
  .refine((r) => r.min < r.max, 'min must be below max');
const StyleSchema = z.enum(['solid', 'inset', 'polaroid']);
export const FrameOptionsSchema = z
  .object({
    styles: z.array(StyleSchema).min(1),
    palette: z.array(hex),
    thicknessRange: range,
    radiusRange: range,
    defaults: z.object({ style: StyleSchema, color: hex, thickness: px, radius: px }).strict(),
    enforce: z.boolean(),
  })
  .strict()
  .refine((o) => o.styles.includes(o.defaults.style), 'defaults.style must be one of styles')
  .superRefine((o, ctx) => {
    // With enforce, the frame a new set starts with must pass validate.
    if (!o.enforce) return;
    const { thickness, radius, color } = o.defaults;
    const t = o.thicknessRange;
    requireInRange(
      ctx,
      thickness,
      t,
      ['defaults', 'thickness'],
      `must stay within thicknessRange ${t.min}..${t.max} with enforce`,
    );
    const r = o.radiusRange;
    requireInRange(
      ctx,
      radius,
      r,
      ['defaults', 'radius'],
      `must stay within radiusRange ${r.min}..${r.max} with enforce`,
    );
    if (o.palette.length > 0 && !inPalette(o.palette, colorFromHex(color)))
      ctx.addIssue({
        code: 'custom',
        path: ['defaults', 'color'],
        message: 'must be in palette with enforce',
      });
  });

/**
 * `styles`: frame styles offered. `palette`: hex swatches for the colour
 * (empty shows the free picker only; with `enforce`, other colours are
 * rejected). `radiusRange`: slider bounds in source px;
 * `thicknessRange`: accepted thicknesses (no slider, `defaults.thickness` applies).
 * `defaults`: values a new frame starts with.
 */
export type FrameOptions = z.infer<typeof FrameOptionsSchema>;

export const FRAME_DEFAULT_OPTIONS: FrameOptions = {
  styles: ['solid', 'inset', 'polaroid'],
  palette: [],
  thicknessRange: { min: 0, max: 512, step: 1 },
  radiusRange: { min: 0, max: 512, step: 1 },
  defaults: { style: 'solid', color: '#ffffff', thickness: 24, radius: 0 },
  enforce: false,
};

export const framePlugin = definePlugin({
  id: 'frame',
  version: 1,
  operations: [frameSet, frameClear],
  initialDocument: { frame: null } as FrameDoc,
  stage: { name: 'frame', order: 600 },
  toPlan: (doc) => (doc.frame === null || doc.frame.thickness === 0 ? null : { ...doc.frame }),
  kernel: { kind: 'core' },
  options: {
    schema: FrameOptionsSchema,
    defaults: FRAME_DEFAULT_OPTIONS,
    describe: {
      styles: 'Frame styles offered (solid, inset, polaroid).',
      palette:
        'Hex swatches for the frame colour; empty shows the free picker only. With enforce, other colours are rejected.',
      thicknessRange:
        'Thicknesses accepted with enforce, in source px; the UI has no slider, defaults.thickness applies.',
      radiusRange: 'Bounds and step of the corner radius slider, in source px.',
      defaults: 'Values a new frame starts with.',
      enforce: 'Reject styles, thickness, radius or (with a palette) colours outside the options.',
    },
  },
  validate: (op, { options, slice }) => {
    if (op.type !== 'frame.set' || !options.enforce) return null;
    // Check the frame the reducer stores, not only the fields this op names: a
    // set on an empty slice fills the other fields from DEFAULT_FRAME.
    const { frame } = frameSet.reduce(slice, op as FrameSetOp);
    if (frame === null) return null;
    if (!options.styles.includes(frame.style)) return `style "${frame.style}" is not offered`;
    const t = options.thicknessRange;
    if (!withinRange(frame.thickness, t)) return `thickness must stay within ${t.min}..${t.max}`;
    const r = options.radiusRange;
    if (!withinRange(frame.radius, r)) return `radius must stay within ${r.min}..${r.max}`;
    if (options.palette.length > 0 && !inPalette(options.palette, frame.color))
      return 'colour is not in the palette';
    return null;
  },
});
