import type { Color, OperationBase, Rect } from '@sealpixel/core';
import { defineOperation, definePlugin, operationBaseShape } from '@sealpixel/plugin-sdk';
import { z } from 'zod';

export interface CropDoc {
  /** Radians, clockwise positive. */
  rotation: number;
  flipX: boolean;
  flipY: boolean;
  /** In rotated-bounding-box space, 0..1. */
  rect: Rect;
  /** Width / height the UI enforces, or null for free. Not used by the renderer. */
  aspect: number | null;
  /** Alpha mask on the output: `circle` keeps the inscribed ellipse, for round avatars. */
  mask: CropMask;
}

export type CropMask = 'none' | 'circle';

/** Merge-sets any subset of the crop state. */
export interface CropSetOp extends OperationBase<'crop.set'> {
  rotation?: number | undefined;
  flipX?: boolean | undefined;
  flipY?: boolean | undefined;
  rect?: Rect | undefined;
  aspect?: number | null | undefined;
  mask?: CropMask | undefined;
}

/** Restores the identity crop. */
export type CropResetOp = OperationBase<'crop.reset'>;

declare module '@sealpixel/core' {
  interface OperationRegistry {
    'crop.set': CropSetOp;
    'crop.reset': CropResetOp;
  }
  interface DocumentRegistry {
    crop: CropDoc;
  }
}

export const IDENTITY_CROP: CropDoc = {
  rotation: 0,
  flipX: false,
  flipY: false,
  rect: { x: 0, y: 0, width: 1, height: 1 },
  aspect: null,
  mask: 'none',
};

const unit = z.number().min(0).max(1);
export const RectSchema = z
  .object({ x: unit, y: unit, width: z.number().gt(0).max(1), height: z.number().gt(0).max(1) })
  .strict()
  .refine((r) => r.x + r.width <= 1 + 1e-9 && r.y + r.height <= 1 + 1e-9, 'rect exceeds bounds');

const base = operationBaseShape;

export const cropSet = defineOperation<CropDoc, CropSetOp>({
  type: 'crop.set',
  schema: z
    .object({
      type: z.literal('crop.set'),
      ...base,
      rotation: z.number().finite().optional(),
      mask: z.enum(['none', 'circle']).optional(),
      flipX: z.boolean().optional(),
      flipY: z.boolean().optional(),
      rect: RectSchema.optional(),
      aspect: z.number().positive().nullable().optional(),
    })
    .strict(),
  reduce: (slice, op) => ({
    rotation: op.rotation ?? slice.rotation,
    flipX: op.flipX ?? slice.flipX,
    flipY: op.flipY ?? slice.flipY,
    rect: op.rect ?? slice.rect,
    aspect: op.aspect === undefined ? slice.aspect : op.aspect,
    mask: op.mask ?? slice.mask ?? 'none',
  }),
});

export const cropReset = defineOperation<CropDoc, CropResetOp>({
  type: 'crop.reset',
  schema: z.object({ type: z.literal('crop.reset'), ...base }).strict(),
  reduce: () => IDENTITY_CROP,
});

export function isIdentityCrop(doc: CropDoc): boolean {
  const r = doc.rect;
  return (
    doc.rotation === 0 &&
    !doc.flipX &&
    !doc.flipY &&
    r.x === 0 &&
    r.y === 0 &&
    doc.mask === 'none' &&
    r.width === 1 &&
    r.height === 1
  );
}

export interface CropAspectOption {
  /** Shown in the aspect menu; a plain ratio such as `16:9` needs no translation. */
  label: string;
  /** width / height, or null for a free rectangle. */
  value: number | null;
}

export interface CropOptions {
  /**
   * Aspect presets in menu order. A list with a free entry (`value: null`)
   * permits every ratio: the tool then offers a custom ratio and both
   * orientations of each preset. A list without one permits its own ratios
   * only, each in the orientation that it gives.
   */
  aspects: CropAspectOption[];
  /**
   * Aspect applied on load and by "Reset crop": a ratio, -1 for the ratio of
   * the source, or null for free. Must be one of `aspects`.
   */
  defaultAspect: number | null;
  /** Enforce rotation, flip, aspect and minSize constraints in logs (client and server). Off, options only shape the UI. */
  enforce: boolean;
  /** Allow rotation: a slider that straightens within ±45°, and buttons that turn by quarters. */
  rotation: boolean;
  /** Allow horizontal and vertical flips. */
  flip: boolean;
  /** Step of the rotation slider in degrees. */
  rotationStep: number;
  /** Smallest crop in source pixels; null for no minimum. */
  minSize: { width: number; height: number } | null;
  /**
   * `circle` turns the crop into a round avatar: the aspect is fixed to 1, the
   * gizmo shows a round mask and the export keeps only the inscribed circle
   * (transparent outside; JPEG flattens onto the background colour).
   */
  shape: 'rect' | 'circle';
  /** Offer the "Reset crop" button. Off (with `enforce`), `crop.reset` is rejected too. */
  reset: boolean;
  /**
   * What the crop tool lets the frame do at the edge of a rotated image. The
   * crop rect lives in the rotated bounding box, which is larger than the
   * image, so a frame may reach area the image does not cover; `fill` paints
   * it. `forbid` keeps the frame inside the turned image during drags and
   * rotations. `allow` lets it out. Shapes the UI only.
   */
  outside: 'forbid' | 'allow';
}

const ratio = z.number().positive().finite();
/** A positive ratio, null for free, or -1 for the source's own ratio. */
const aspectValue = z.union([ratio, z.literal(-1)]).nullable();
export const CropOptionsSchema = z
  .object({
    aspects: z.array(z.object({ label: z.string().min(1), value: aspectValue }).strict()).min(1),
    defaultAspect: aspectValue,
    enforce: z.boolean(),
    rotation: z.boolean(),
    flip: z.boolean(),
    rotationStep: z.number().positive().max(90),
    minSize: z
      .object({ width: z.number().int().positive(), height: z.number().int().positive() })
      .strict()
      .nullable(),
    shape: z.enum(['rect', 'circle']),
    reset: z.boolean(),
    outside: z.enum(['forbid', 'allow']),
  })
  .strict()
  .refine(
    (o) => o.defaultAspect === null || o.aspects.some((a) => sameRatio(a.value, o.defaultAspect)),
    'defaultAspect must be one of aspects',
  );

export const CROP_DEFAULT_OPTIONS: CropOptions = {
  aspects: [
    { label: 'crop.aspect.free', value: null },
    { label: 'crop.aspect.original', value: -1 },
    { label: 'crop.aspect.square', value: 1 },
    { label: '3:2', value: 3 / 2 },
    { label: '4:3', value: 4 / 3 },
    { label: '5:4', value: 5 / 4 },
    { label: '7:5', value: 7 / 5 },
    { label: '16:9', value: 16 / 9 },
    { label: '2:1', value: 2 },
    { label: '3:1', value: 3 },
  ],
  defaultAspect: null,
  enforce: false,
  rotation: true,
  flip: true,
  rotationStep: 0.5,
  minSize: null,
  shape: 'rect',
  reset: true,
  outside: 'forbid',
};

/** `value: -1` is the marker for "the source's own ratio"; the tool resolves it per image. */
export const ORIGINAL_ASPECT = -1;

function sameRatio(a: number | null, b: number | null): boolean {
  if (a === null || b === null) return a === b;
  return Math.abs(a - b) < 1e-6;
}

export const cropPlugin = definePlugin({
  id: 'crop',
  version: 1,
  operations: [cropSet, cropReset],
  initialDocument: IDENTITY_CROP,
  stage: { name: 'crop', order: 400 },
  toPlan: (doc) =>
    isIdentityCrop(doc)
      ? null
      : {
          rotation: doc.rotation,
          flipX: doc.flipX,
          flipY: doc.flipY,
          rect: doc.rect,
          // Omitted when none so existing plans and their goldens stay byte-identical.
          ...(doc.mask === 'circle' ? { mask: 'circle' } : {}),
        },
  kernel: { kind: 'core' },
  options: {
    schema: CropOptionsSchema,
    defaults: CROP_DEFAULT_OPTIONS,
    describe: {
      aspects:
        'Aspect presets in menu order; value null = free, -1 = the source ratio. With a free entry, every ratio is permitted: the tool offers a custom ratio and both orientations of each preset.',
      defaultAspect:
        'Aspect applied on load and by Reset crop: a ratio, -1 for the source ratio, or null.',
      enforce: 'Enforce rotation, flip, aspect and minSize constraints in logs.',
      rotation:
        'Allow rotation: a slider that straightens within ±45°, and buttons that turn by quarters.',
      flip: 'Allow flips.',
      rotationStep: 'Rotation slider step in degrees.',
      minSize: 'Smallest crop in source pixels, or null.',
      shape: 'rect, or circle for a round avatar (square aspect, round mask, transparent outside).',
      reset: 'Offer the Reset crop button; off with enforce, crop.reset is rejected.',
      outside:
        'forbid keeps the crop frame inside the rotated image during drags and rotations; allow lets it reach the bounding box, where fill paints. UI only.',
    },
  },
  initialOps: ({ options, source }) => {
    if (options.shape === 'circle') {
      return [
        {
          type: 'crop.set',
          aspect: 1,
          mask: 'circle',
          rect: centredSquare(source),
        } as Omit<CropSetOp, 'id'>,
      ];
    }
    if (options.defaultAspect === null) return [];
    const aspect =
      options.defaultAspect === ORIGINAL_ASPECT
        ? source.width / source.height
        : options.defaultAspect;
    // The largest centred frame of the ratio, so the frame has the ratio from the start.
    const rect = centredRect(source, aspect);
    const whole = rect.width > 1 - 1e-9 && rect.height > 1 - 1e-9;
    return [{ type: 'crop.set', aspect, ...(whole ? {} : { rect }) } as Omit<CropSetOp, 'id'>];
  },
  validate: (op, { options, slice, source }) => {
    if (!options.enforce) return null;
    if (op.type === 'crop.reset') {
      if (!options.reset) return 'resetting the crop is disabled';
      if (options.shape === 'circle')
        return 'the crop is a circle; reset would drop the round mask';
      return null;
    }
    if (op.type !== 'crop.set') return null;
    const o = op as CropSetOp;
    if (!options.rotation && o.rotation !== undefined && Math.abs(o.rotation) > 1e-9)
      return 'rotation is disabled';
    if (!options.flip && (o.flipX === true || o.flipY === true)) return 'flipping is disabled';
    if (options.shape === 'circle') {
      if (o.mask === 'none') return 'the crop is a circle';
      if (o.aspect !== undefined && o.aspect !== 1) return 'a circle crop is square';
    }
    if (o.aspect !== undefined && o.aspect !== null) {
      const aspect = o.aspect;
      const original = source.width / source.height;
      // A free entry permits every rect, so a ratio adds no freedom.
      const ok = options.aspects.some(
        (a) =>
          a.value === null ||
          (a.value === ORIGINAL_ASPECT ? sameRatio(original, aspect) : sameRatio(a.value, aspect)),
      );
      if (!ok) return 'aspect ratio is not offered by this editor';
    }
    if (options.minSize && o.rect) {
      const rotation = o.rotation ?? slice.rotation;
      const bw =
        source.width * Math.abs(Math.cos(rotation)) + source.height * Math.abs(Math.sin(rotation));
      const bh =
        source.width * Math.abs(Math.sin(rotation)) + source.height * Math.abs(Math.cos(rotation));
      if (
        o.rect.width * bw + 0.5 < options.minSize.width ||
        o.rect.height * bh + 0.5 < options.minSize.height
      )
        return `crop is smaller than ${options.minSize.width}×${options.minSize.height} px`;
    }
    return null;
  },
  // `validate` sees one op at a time, so a log without a crop op passes it. The final state
  // must carry the round mask and a square rect.
  validateDocument: (slice, { options, source }) => {
    if (!options.enforce || options.shape !== 'circle') return null;
    if (slice.mask !== 'circle') return 'the circle crop has no round mask';
    const r = slice.rect;
    const { bw, bh } = boundingBox(source, slice.rotation);
    const w = r.width * bw;
    const h = r.height * bh;
    // A working copy and the stage round their sizes, so the tool's square is square
    // only within a small tolerance.
    if (Math.abs(w - h) > Math.max(1, 0.01 * Math.max(w, h))) return 'a circle crop is square';
    return null;
  },
});

/**
 * The largest centred square in source pixels, as a rect normalised to the unrotated source.
 * The initial op of a circle crop writes it, so an untouched crop is a circle and not an
 * ellipse on a non-square source.
 */
function centredSquare(source: { width: number; height: number }): Rect {
  return centredRect(source, 1);
}

/** The largest centred rect with `aspect` (width / height in pixels), normalised to the source. */
function centredRect(source: { width: number; height: number }, aspect: number): Rect {
  const w = Math.min(source.width, source.height * aspect);
  // A division can leave a rounding error above 1, which the edit log does not take.
  const width = Math.min(1, w / source.width);
  const height = Math.min(1, w / aspect / source.height);
  return { x: (1 - width) / 2, y: (1 - height) / 2, width, height };
}

function boundingBox(
  source: { width: number; height: number },
  rotation: number,
): { bw: number; bh: number } {
  const cos = Math.abs(Math.cos(rotation));
  const sin = Math.abs(Math.sin(rotation));
  return {
    bw: source.width * cos + source.height * sin,
    bh: source.width * sin + source.height * cos,
  };
}

export type { Color };
