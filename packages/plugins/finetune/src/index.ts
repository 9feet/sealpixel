import type { OperationBase } from '@sealpixel/core';
import {
  defineOperation,
  definePlugin,
  operationBaseShape,
  requireInRange,
  withinRange,
} from '@sealpixel/plugin-sdk';
import { z } from 'zod';

/** All -1..1 except gamma (0.1..10, identity 1). */
export interface FinetuneParams {
  brightness: number;
  contrast: number;
  saturation: number;
  exposure: number;
  gamma: number;
  clarity: number;
  vignette: number;
}

export type FinetuneDoc = FinetuneParams;

/** Merge-sets any subset of the parameters. */
export interface FinetuneSetOp extends OperationBase<'finetune.set'> {
  params: { [K in keyof FinetuneParams]?: FinetuneParams[K] | undefined };
}

export type FinetuneResetOp = OperationBase<'finetune.reset'>;

declare module '@sealpixel/core' {
  interface OperationRegistry {
    'finetune.set': FinetuneSetOp;
    'finetune.reset': FinetuneResetOp;
  }
  interface DocumentRegistry {
    finetune: FinetuneDoc;
  }
}

export const DEFAULT_FINETUNE: FinetuneParams = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  exposure: 0,
  gamma: 1,
  clarity: 0,
  vignette: 0,
};

const signed = z.number().min(-1).max(1);
export const FinetuneParamsSchema = z
  .object({
    brightness: signed,
    contrast: signed,
    saturation: signed,
    exposure: z.number().min(-3).max(3),
    gamma: z.number().min(0.1).max(10),
    clarity: signed,
    vignette: signed,
  })
  .strict();

const base = operationBaseShape;

export const finetuneSet = defineOperation<FinetuneDoc, FinetuneSetOp>({
  type: 'finetune.set',
  schema: z
    .object({ type: z.literal('finetune.set'), ...base, params: FinetuneParamsSchema.partial() })
    .strict(),
  reduce: (slice, op) => {
    const next = { ...slice };
    for (const key of Object.keys(DEFAULT_FINETUNE) as (keyof FinetuneParams)[]) {
      const v = op.params[key];
      if (v !== undefined) next[key] = v;
    }
    return next;
  },
});

export const finetuneReset = defineOperation<FinetuneDoc, FinetuneResetOp>({
  type: 'finetune.reset',
  schema: z.object({ type: z.literal('finetune.reset'), ...base }).strict(),
  reduce: () => DEFAULT_FINETUNE,
});

/** Contributes only the non-identity parameters to the shared `color` stage. */
export type FinetuneControl = keyof FinetuneParams;
export interface FinetuneRange {
  min: number;
  max: number;
  step: number;
}

const CONTROLS = [
  'brightness',
  'contrast',
  'saturation',
  'exposure',
  'gamma',
  'clarity',
  'vignette',
] as const;
const rangeSchema = z
  .object({ min: z.number().finite(), max: z.number().finite(), step: z.number().positive() })
  .strict()
  .refine((r) => r.min < r.max, 'min must be below max');
/** The bounds of `FinetuneParamsSchema`, per control. A slider range must stay inside them. */
const PARAM_BOUNDS: Record<(typeof CONTROLS)[number], { min: number; max: number }> = {
  brightness: { min: -1, max: 1 },
  contrast: { min: -1, max: 1 },
  saturation: { min: -1, max: 1 },
  exposure: { min: -3, max: 3 },
  gamma: { min: 0.1, max: 10 },
  clarity: { min: -1, max: 1 },
  vignette: { min: -1, max: 1 },
};
export const FinetuneOptionsSchema = z
  .object({
    controls: z.array(z.enum(CONTROLS)).min(1),
    ranges: z.partialRecord(z.enum(CONTROLS), rangeSchema),
    defaults: FinetuneParamsSchema.partial(),
    enforce: z.boolean(),
  })
  .strict()
  .superRefine((o, ctx) => {
    // A slider value outside the op schema is written to the log and then fails every parse.
    for (const [control, r] of Object.entries(o.ranges)) {
      const b = PARAM_BOUNDS[control as FinetuneControl];
      if (r && (r.min < b.min || r.max > b.max))
        ctx.addIssue({
          code: 'custom',
          path: ['ranges', control],
          message: `must stay within ${b.min}..${b.max}`,
        });
    }
    // With enforce, the initial op built from the defaults must pass validate.
    if (!o.enforce) return;
    for (const [control, value] of Object.entries(o.defaults)) {
      if (value === undefined) continue;
      const c = control as FinetuneControl;
      if (!o.controls.includes(c)) {
        ctx.addIssue({ code: 'custom', path: ['defaults', c], message: 'is not in controls' });
        continue;
      }
      const r = o.ranges[c] ?? FINETUNE_BUILTIN_RANGES[c];
      requireInRange(
        ctx,
        value,
        r,
        ['defaults', c],
        `must stay within the range ${r.min}..${r.max} with enforce`,
      );
    }
  });

/**
 * `controls`: parameters shown, in order (others are rejected). `ranges`:
 * slider bounds per parameter, overriding the built-in range. `defaults`:
 * values applied to a freshly loaded image.
 */
export type FinetuneOptions = z.infer<typeof FinetuneOptionsSchema>;

export const FINETUNE_BUILTIN_RANGES: Record<FinetuneControl, FinetuneRange> = {
  brightness: { min: -1, max: 1, step: 0.01 },
  contrast: { min: -1, max: 1, step: 0.01 },
  saturation: { min: -1, max: 1, step: 0.01 },
  exposure: { min: -3, max: 3, step: 0.01 },
  gamma: { min: 0.1, max: 4, step: 0.01 },
  clarity: { min: -1, max: 1, step: 0.01 },
  vignette: { min: -1, max: 1, step: 0.01 },
};

export const FINETUNE_DEFAULT_OPTIONS: FinetuneOptions = {
  controls: [...CONTROLS],
  ranges: {},
  defaults: {},
  enforce: false,
};

/** The effective slider range for a control. */
export function finetuneRange(options: FinetuneOptions, control: FinetuneControl): FinetuneRange {
  return options.ranges[control] ?? FINETUNE_BUILTIN_RANGES[control];
}

export const finetunePlugin = definePlugin({
  id: 'finetune',
  version: 1,
  operations: [finetuneSet, finetuneReset],
  initialDocument: DEFAULT_FINETUNE,
  // After crop (400) and fill (410): the colour grade applies to the output
  // frame, so vignette and clarity follow the crop, and it also grades the
  // redactions and annotations drawn before crop.
  stage: { name: 'color', order: 450 },
  toPlan: (doc) => {
    const params: Record<string, number> = {};
    for (const key of Object.keys(DEFAULT_FINETUNE) as (keyof FinetuneParams)[]) {
      if (doc[key] !== DEFAULT_FINETUNE[key]) params[key] = doc[key];
    }
    return Object.keys(params).length === 0 ? null : params;
  },
  kernel: { kind: 'core' },
  options: {
    schema: FinetuneOptionsSchema,
    defaults: FINETUNE_DEFAULT_OPTIONS,
    describe: {
      controls: 'Parameters shown, in order; others are rejected.',
      ranges:
        'Slider bounds per parameter, overriding the built-in range; inside the op range of the parameter.',
      defaults: 'Values applied to a freshly loaded image.',
      enforce: 'Reject ops that touch hidden controls or leave the configured ranges.',
    },
  },
  initialOps: ({ options }) =>
    Object.keys(options.defaults).length === 0
      ? []
      : [{ type: 'finetune.set', params: options.defaults } as Omit<FinetuneSetOp, 'id'>],
  validate: (op, { options }) => {
    if (op.type !== 'finetune.set' || !options.enforce) return null;
    for (const [key, value] of Object.entries((op as FinetuneSetOp).params)) {
      const control = key as FinetuneControl;
      if (value === undefined) continue;
      if (!options.controls.includes(control)) return `"${control}" is not offered by this editor`;
      const r = finetuneRange(options, control);
      if (!withinRange(value, r)) return `"${control}" must stay within ${r.min}..${r.max}`;
    }
    return null;
  },
});
