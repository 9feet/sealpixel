import type { OperationBase, SourcePx } from '@sealpixel/core';
import {
  type Area,
  type AreaKind,
  AreaSchema,
  areaToPlan,
  defineOperation,
  definePlugin,
  operationBaseShape,
  requireInRange,
  withinRange,
} from '@sealpixel/plugin-sdk';
import { z } from 'zod';

/**
 * `pixelate` and `blur` are cosmetic: they compute the result from the pixels
 * under the region, so it carries information about them. `mosaic` takes its
 * colours from around the region and covers every pixel the region touches, so
 * the result carries none.
 */
export type RedactMode = 'pixelate' | 'blur' | 'mosaic';
/**
 * A rectangle or an ellipse, each with an optional turn about its centre, or a
 * closed polygon. See {@link Area}.
 */
export type RedactRegion = Area;

export interface Redaction {
  /** Stable id used by update and remove. */
  id: string;
  region: RedactRegion;
  mode: RedactMode;
  /**
   * Pixelate or mosaic cell size, or blur diameter, in source pixels. A
   * pixelate cell is never smaller than 2 rendered pixels, whatever the amount.
   */
  amount: SourcePx;
  /**
   * Width of the soft edge outside the region, in source pixels. Every pixel
   * the region touches gets the full effect. Outside, the effect fades to
   * nothing at this distance. Absent or 0 is a hard edge.
   */
  feather?: SourcePx | undefined;
}

export interface RedactDoc {
  regions: Redaction[];
}

export interface RedactAddOp extends OperationBase<'redact.add'> {
  region: RedactRegion;
  mode: RedactMode;
  amount: SourcePx;
  /** Soft edge outside the region, in source px. Defaults to 0. See {@link Redaction.feather}. */
  feather?: SourcePx | undefined;
  /** Id of the new redaction. Defaults to the op id. */
  regionId?: string | undefined;
}
export interface RedactUpdateOp extends OperationBase<'redact.update'> {
  regionId: string;
  region?: RedactRegion | undefined;
  mode?: RedactMode | undefined;
  amount?: SourcePx | undefined;
  feather?: SourcePx | undefined;
}
export interface RedactRemoveOp extends OperationBase<'redact.remove'> {
  regionId: string;
}
export type RedactClearOp = OperationBase<'redact.clear'>;

declare module '@sealpixel/core' {
  interface OperationRegistry {
    'redact.add': RedactAddOp;
    'redact.update': RedactUpdateOp;
    'redact.remove': RedactRemoveOp;
    'redact.clear': RedactClearOp;
  }
  interface DocumentRegistry {
    redact: RedactDoc;
  }
}

export const RegionSchema = AreaSchema;
const ModeSchema = z.enum(['pixelate', 'blur', 'mosaic']);
/**
 * Version 2 added the `mosaic` mode. Version 3 renders a pixelate cell of at
 * least 2 pixels; the bump changes the render cache key, so a render of an
 * older log with a smaller cell is not served again. Version 4 added the
 * `ellipse` region, the `rotation` of a rect or ellipse, and the soft edge
 * `feather`. An older op is
 * valid as it is: a turned rectangle that an older log wrote as a four-point
 * path stays a path.
 */
const unchanged = (_from: number, op: unknown) => op;
/**
 * An op accepts any positive amount, so a log written before the options
 * minimum below still loads. The kernel renders a pixelate cell of at least
 * two pixels whatever the amount: a one-pixel cell would show the pixel itself.
 */
const AmountSchema = z.number().gt(0).max(4096);
/** Host options start at 2 source px, the smallest cell that hides a pixel. */
const OptionAmountSchema = AmountSchema.min(2);
/** The render core accepts a soft edge of 0 to 512 source px. */
const FeatherSchema = z.number().min(0).max(512);
const base = operationBaseShape;

export const redactAdd = defineOperation<RedactDoc, RedactAddOp>({
  type: 'redact.add',
  schema: z
    .object({
      type: z.literal('redact.add'),
      ...base,
      region: RegionSchema,
      mode: ModeSchema,
      amount: AmountSchema,
      feather: FeatherSchema.optional(),
      regionId: z.string().min(1).optional(),
    })
    .strict(),
  migrate: unchanged,
  reduce: (slice, op) => ({
    regions: [
      ...slice.regions.filter((r) => r.id !== (op.regionId ?? op.id)),
      {
        id: op.regionId ?? op.id,
        region: op.region,
        mode: op.mode,
        amount: op.amount,
        ...(op.feather !== undefined && { feather: op.feather }),
      },
    ],
  }),
});

export const redactUpdate = defineOperation<RedactDoc, RedactUpdateOp>({
  type: 'redact.update',
  schema: z
    .object({
      type: z.literal('redact.update'),
      ...base,
      regionId: z.string().min(1),
      region: RegionSchema.optional(),
      mode: ModeSchema.optional(),
      amount: AmountSchema.optional(),
      feather: FeatherSchema.optional(),
    })
    .strict(),
  migrate: unchanged,
  reduce: (slice, op) => ({
    regions: slice.regions.map((r) =>
      r.id === op.regionId
        ? {
            ...r,
            region: op.region ?? r.region,
            mode: op.mode ?? r.mode,
            amount: op.amount ?? r.amount,
            ...(op.feather !== undefined && { feather: op.feather }),
          }
        : r,
    ),
  }),
});

export const redactRemove = defineOperation<RedactDoc, RedactRemoveOp>({
  type: 'redact.remove',
  schema: z
    .object({ type: z.literal('redact.remove'), ...base, regionId: z.string().min(1) })
    .strict(),
  migrate: unchanged,
  reduce: (slice, op) => ({ regions: slice.regions.filter((r) => r.id !== op.regionId) }),
});

export const redactClear = defineOperation<RedactDoc, RedactClearOp>({
  type: 'redact.clear',
  schema: z.object({ type: z.literal('redact.clear'), ...base }).strict(),
  migrate: unchanged,
  reduce: () => ({ regions: [] }),
});

export interface RedactOptions {
  /** Redaction modes offered. */
  modes: RedactMode[];
  /** Region shapes the user may draw. A turned rectangle is a `rect`. */
  shapes: AreaKind[];
  defaultMode: RedactMode;
  /** Cell size or blur diameter a new region starts with, in source px. At least 2. */
  defaultAmount: number;
  amountRange: { min: number; max: number; step: number };
  /** Soft edge a new region starts with, in source px. 0 is a hard edge. */
  defaultFeather: number;
  /** Soft edges accepted with enforce, and the bounds of the control, in source px. */
  featherRange: { min: number; max: number; step: number };
  /** Offer the soft-edge control. With enforce, off rejects a soft edge. */
  feather: boolean;
  /** Enforce modes, shapes, amount and feather ranges in logs (client and server). */
  enforce: boolean;
  /** Offer handles to resize and turn a region after it is drawn. UI only. */
  transform: boolean;
}

export const RedactOptionsSchema = z
  .object({
    modes: z.array(ModeSchema).min(1),
    shapes: z.array(z.enum(['rect', 'ellipse', 'path'])).min(1),
    defaultMode: ModeSchema,
    defaultAmount: OptionAmountSchema,
    amountRange: z
      .object({ min: OptionAmountSchema, max: OptionAmountSchema, step: z.number().positive() })
      .strict()
      .refine((r) => r.min < r.max, 'min must be below max'),
    defaultFeather: FeatherSchema,
    featherRange: z
      .object({ min: FeatherSchema, max: FeatherSchema, step: z.number().positive() })
      .strict()
      .refine((r) => r.min < r.max, 'min must be below max'),
    feather: z.boolean(),
    enforce: z.boolean(),
    transform: z.boolean(),
  })
  .strict()
  .refine((o) => o.modes.includes(o.defaultMode), 'defaultMode must be one of modes')
  .superRefine((o, ctx) => {
    requireInRange(
      ctx,
      o.defaultAmount,
      o.amountRange,
      [],
      'defaultAmount must lie within amountRange',
    );
    // With the soft-edge control off, featherRange bounds nothing: validate skips it.
    if (o.feather)
      requireInRange(
        ctx,
        o.defaultFeather,
        o.featherRange,
        [],
        'defaultFeather must lie within featherRange',
      );
    // With enforce and the soft-edge control off, validate rejects every soft edge,
    // so a new region must start with a hard edge.
    if (o.enforce && !o.feather && o.defaultFeather > 0)
      ctx.addIssue({
        code: 'custom',
        path: ['defaultFeather'],
        message: 'must be 0 when feather is off with enforce',
      });
  });

export const REDACT_DEFAULT_OPTIONS: RedactOptions = {
  modes: ['pixelate', 'blur', 'mosaic'],
  shapes: ['rect', 'ellipse', 'path'],
  defaultMode: 'mosaic',
  defaultAmount: 12,
  amountRange: { min: 2, max: 128, step: 1 },
  defaultFeather: 0,
  featherRange: { min: 0, max: 512, step: 1 },
  feather: true,
  enforce: false,
  transform: true,
};

export const redactPlugin = definePlugin({
  id: 'redact',
  version: 4,
  operations: [redactAdd, redactUpdate, redactRemove, redactClear],
  initialDocument: { regions: [] } as RedactDoc,
  stage: { name: 'redact', order: 200 },
  toPlan: (doc) =>
    doc.regions.length === 0
      ? null
      : {
          regions: doc.regions.map((r) => ({
            region: areaToPlan(r.region),
            mode: r.mode,
            amount: r.amount,
            // A hard edge leaves the field out, so its plan is unchanged.
            ...(r.feather ? { feather: r.feather } : {}),
          })),
        },
  kernel: { kind: 'core' },
  options: {
    schema: RedactOptionsSchema,
    defaults: REDACT_DEFAULT_OPTIONS,
    describe: {
      modes:
        'Redaction modes offered (pixelate, blur, mosaic). Only mosaic leaves no information about the covered pixels.',
      shapes:
        'Region shapes the user may draw (rect, ellipse, path). A rect or an ellipse may be turned. With enforce, a region is checked by its kind.',
      defaultMode: 'Mode a new region starts with.',
      defaultAmount:
        'Cell size or blur diameter a new region starts with, in source px. At least 2: a pixelate cell of one pixel shows the pixel.',
      amountRange:
        'Amounts accepted with enforce, min at least 2; the UI has no slider, new regions use defaultAmount.',
      defaultFeather:
        'Soft edge a new region starts with, in source px. 0 is a hard edge. The edge fades outside the region only: every pixel the region touches stays fully covered.',
      featherRange:
        'Soft edges accepted with enforce, and the bounds of the control, in source px. Within 0..512.',
      feather:
        'Offer the soft-edge slider in the redact panel. Off, new regions use defaultFeather. Off with enforce, a soft edge above 0 is rejected.',
      enforce: 'Reject regions with modes, shapes, amounts or soft edges outside the options.',
      transform: 'Handles to resize and turn a region after it is drawn. UI only.',
    },
  },
  validate: (op, { options }) => {
    if ((op.type !== 'redact.add' && op.type !== 'redact.update') || !options.enforce) return null;
    const o = op as RedactAddOp | RedactUpdateOp;
    if (o.mode !== undefined && !options.modes.includes(o.mode))
      return `mode "${o.mode}" is not offered`;
    if (o.region !== undefined && !options.shapes.includes(o.region.kind))
      return `region shape "${o.region.kind}" is not offered`;
    if (o.amount !== undefined && !withinRange(o.amount, options.amountRange))
      return `amount must stay within ${options.amountRange.min}..${options.amountRange.max}`;
    // An add without a feather has a hard edge, 0, which the range must hold too.
    const feather = o.type === 'redact.add' ? (o.feather ?? 0) : o.feather;
    if (feather !== undefined) {
      if (!options.feather && feather > 0) return 'soft edges are disabled';
      const r = options.featherRange;
      if (options.feather && !withinRange(feather, r))
        return `feather must stay within ${r.min}..${r.max}`;
    }
    return null;
  },
});
