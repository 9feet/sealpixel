import type { OperationBase } from '@sealpixel/core';
import { defineOperation, definePlugin, operationBaseShape } from '@sealpixel/plugin-sdk';
import { z } from 'zod';

export type Fit = 'contain' | 'cover' | 'fill';

export interface ResizeTarget {
  width: number | null;
  height: number | null;
  fit: Fit;
  upscale: boolean;
}

export interface ResizeDoc {
  target: ResizeTarget | null;
}

export interface ResizeSetOp extends OperationBase<'resize.set'> {
  width?: number | null | undefined;
  height?: number | null | undefined;
  fit?: Fit | undefined;
  upscale?: boolean | undefined;
}

export type ResizeClearOp = OperationBase<'resize.clear'>;

declare module '@sealpixel/core' {
  interface OperationRegistry {
    'resize.set': ResizeSetOp;
    'resize.clear': ResizeClearOp;
  }
  interface DocumentRegistry {
    resize: ResizeDoc;
  }
}

const px = z.number().int().positive().max(65535);
const base = operationBaseShape;

export const resizeSet = defineOperation<ResizeDoc, ResizeSetOp>({
  type: 'resize.set',
  schema: z
    .object({
      type: z.literal('resize.set'),
      ...base,
      width: px.nullable().optional(),
      height: px.nullable().optional(),
      fit: z.enum(['contain', 'cover', 'fill']).optional(),
      upscale: z.boolean().optional(),
    })
    .strict(),
  reduce: (slice, op) => {
    const prev = slice.target ?? {
      width: null,
      height: null,
      fit: 'contain' as Fit,
      upscale: false,
    };
    const target: ResizeTarget = {
      width: op.width === undefined ? prev.width : op.width,
      height: op.height === undefined ? prev.height : op.height,
      fit: op.fit ?? prev.fit,
      upscale: op.upscale ?? prev.upscale,
    };
    return { target: target.width === null && target.height === null ? null : target };
  },
});

export const resizeClear = defineOperation<ResizeDoc, ResizeClearOp>({
  type: 'resize.clear',
  schema: z.object({ type: z.literal('resize.clear'), ...base }).strict(),
  reduce: () => ({ target: null }),
});

const FitSchema = z.enum(['contain', 'cover', 'fill']);
export const ResizeOptionsSchema = z
  .object({
    presets: z.array(
      z
        .object({ label: z.string().min(1), width: px.optional(), height: px.optional() })
        .strict()
        .refine(
          (p) => p.width !== undefined || p.height !== undefined,
          'a preset needs width or height',
        ),
    ),
    max: z.object({ width: px, height: px }).strict().nullable(),
    upscale: z.boolean(),
    fits: z.array(FitSchema).min(1),
    defaultFit: FitSchema,
    enforce: z.boolean(),
  })
  .strict()
  .refine((o) => o.fits.includes(o.defaultFit), 'defaultFit must be one of fits')
  .superRefine((o, ctx) => {
    // With enforce and max, a preset is a target that validate must accept.
    if (!o.enforce || !o.max) return;
    const max = o.max;
    o.presets.forEach((p, i) => {
      if (p.width === undefined || p.height === undefined)
        ctx.addIssue({
          code: 'custom',
          path: ['presets', i],
          message: 'needs both width and height when max is set with enforce',
        });
      else if (p.width > max.width || p.height > max.height)
        ctx.addIssue({
          code: 'custom',
          path: ['presets', i],
          message: `must stay within max ${max.width}x${max.height} with enforce`,
        });
    });
  });

/**
 * `presets`: quick picks `{ label, width?, height? }`. `max`: largest output
 * allowed, or null. `upscale`: allow output larger than the source. `fits`:
 * fit modes offered. `defaultFit`: fit a new target starts with.
 */
export type ResizeOptions = z.infer<typeof ResizeOptionsSchema>;

export const RESIZE_DEFAULT_OPTIONS: ResizeOptions = {
  presets: [],
  max: null,
  upscale: true,
  fits: ['contain', 'cover', 'fill'],
  defaultFit: 'contain',
  enforce: false,
};

export const resizePlugin = definePlugin({
  id: 'resize',
  version: 1,
  operations: [resizeSet, resizeClear],
  initialDocument: { target: null } as ResizeDoc,
  stage: { name: 'resize', order: 800 },
  toPlan: (doc) => {
    const t = doc.target;
    if (t === null) return null;
    return {
      ...(t.width === null ? {} : { width: t.width }),
      ...(t.height === null ? {} : { height: t.height }),
      fit: t.fit,
      upscale: t.upscale,
    };
  },
  kernel: { kind: 'core' },
  options: {
    schema: ResizeOptionsSchema,
    defaults: RESIZE_DEFAULT_OPTIONS,
    describe: {
      presets: 'Quick picks: { label, width?, height? }.',
      max: 'Largest output allowed, or null.',
      upscale: 'Allow output larger than the source.',
      fits: 'Fit modes offered.',
      defaultFit: 'Fit a new target starts with.',
      enforce:
        'Reject targets above max, disallowed fits or upscaling. With max, a target needs both width and height.',
    },
  },
  validate: (op, { options, slice }) => {
    if (op.type !== 'resize.set' || !options.enforce) return null;
    const o = op as ResizeSetOp;
    // Check the target the reducer stores, not only the fields this op names.
    const { target } = resizeSet.reduce(slice, o);
    if (target === null) return null;
    if (!options.fits.includes(target.fit)) return `fit "${target.fit}" is not offered`;
    if (!options.upscale && target.upscale) return 'upscaling is disabled';
    if (options.max) {
      if (target.width !== null && target.width > options.max.width)
        return `width exceeds ${options.max.width}`;
      if (target.height !== null && target.height > options.max.height)
        return `height exceeds ${options.max.height}`;
      // With one side, the core derives the other from the aspect ratio of the
      // image as it reaches the resize stage, which validate cannot know. Only
      // a target with both sides bounds the output: every fit stays inside it.
      if (target.width === null || target.height === null)
        return `a target needs both width and height when max (${options.max.width}x${options.max.height}) is set`;
    }
    return null;
  },
});
