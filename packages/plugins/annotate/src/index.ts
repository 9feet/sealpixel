import type { AssetDeclaration, Color, OperationBase, Rect, SourcePx } from '@sealpixel/core';
import {
  type Area,
  AreaRotationSchema,
  AssetOptionSchema,
  ColorSchema,
  defineOperation,
  definePlugin,
  HexColorSchema,
  inPalette,
  operationBaseShape,
  requireInRange,
  colorFromHex as sdkColorFromHex,
  withinRange,
} from '@sealpixel/plugin-sdk';
import { z } from 'zod';

export interface Stroke {
  color: Color;
  width: SourcePx;
}
export type TextAlign = 'left' | 'center' | 'right';
export type Point = [number, number];

/**
 * A rect or an ellipse is the shared {@link Area} of the same kind: `rect`,
 * and `rotation` in radians, clockwise, about the rect centre. Its `rect` may
 * reach outside the image.
 */
export type Shape =
  | (Extract<Area, { kind: 'rect' }> & {
      stroke?: Stroke | undefined;
      fill?: Color | undefined;
      radius?: SourcePx | undefined;
    })
  | (Extract<Area, { kind: 'ellipse' }> & {
      stroke?: Stroke | undefined;
      fill?: Color | undefined;
    })
  | { kind: 'line'; from: Point; to: Point; stroke: Stroke }
  | { kind: 'arrow'; from: Point; to: Point; stroke: Stroke; head?: SourcePx | undefined }
  | {
      kind: 'path';
      points: Point[];
      stroke: Stroke;
      closed?: boolean | undefined;
      fill?: Color | undefined;
    }
  | {
      kind: 'text';
      rect: Rect;
      text: string;
      font: string;
      size: SourcePx;
      color: Color;
      align?: TextAlign | undefined;
      lineHeight?: number | undefined;
      background?: Color | undefined;
      padding?: SourcePx | undefined;
      rotation?: number | undefined;
    };

export interface Annotation {
  id: string;
  shape: Shape;
}

export interface AnnotateDoc {
  /** Drawn in order: later entries are on top. */
  shapes: Annotation[];
}

export interface AnnotateAddOp extends OperationBase<'annotate.add'> {
  shape: Shape;
  shapeId?: string | undefined;
}
export interface AnnotateUpdateOp extends OperationBase<'annotate.update'> {
  shapeId: string;
  shape: Shape;
}
export interface AnnotateRemoveOp extends OperationBase<'annotate.remove'> {
  shapeId: string;
}
export interface AnnotateReorderOp extends OperationBase<'annotate.reorder'> {
  /** Complete new order of shape ids. Unknown ids are ignored, a repeated id keeps its first place, missing ids keep their relative order at the end. */
  order: string[];
}
export type AnnotateClearOp = OperationBase<'annotate.clear'>;

declare module '@sealpixel/core' {
  interface OperationRegistry {
    'annotate.add': AnnotateAddOp;
    'annotate.update': AnnotateUpdateOp;
    'annotate.remove': AnnotateRemoveOp;
    'annotate.reorder': AnnotateReorderOp;
    'annotate.clear': AnnotateClearOp;
  }
  interface DocumentRegistry {
    annotate: AnnotateDoc;
  }
}

/** sha256 of `assets/Roboto-Regular.ttf`. */
export const DEFAULT_FONT_HASH = '56a45233d29f11b4dfb86d248e921939d115778f87325e7ae8cc108383d6664d';

/**
 * Default font shipped with the plugin. The url points into this package so
 * bundlers emit the file as an asset; hosts may override it with the `fonts` option.
 */
export const DEFAULT_FONT: AssetDeclaration = {
  id: 'font.roboto',
  hash: DEFAULT_FONT_HASH,
  url: new URL('../assets/Roboto-Regular.ttf', import.meta.url).href,
};

const unit = z.number().min(0).max(1);
const num = z.number().finite();
const px = z.number().finite().min(0).max(4096);
const PointSchema = z.tuple([num, num]);
const RectSchema = z
  .object({ x: num, y: num, width: z.number().min(0), height: z.number().min(0) })
  .strict();
const StrokeSchema = z.object({ color: ColorSchema, width: px }).strict();

export const ShapeSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('rect'),
      rect: RectSchema,
      stroke: StrokeSchema.optional(),
      fill: ColorSchema.optional(),
      radius: px.optional(),
      rotation: AreaRotationSchema.optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('ellipse'),
      rect: RectSchema,
      stroke: StrokeSchema.optional(),
      fill: ColorSchema.optional(),
      rotation: AreaRotationSchema.optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('line'),
      from: PointSchema,
      to: PointSchema,
      stroke: StrokeSchema.extend({ width: px.gt(0) }),
    })
    .strict(),
  z
    .object({
      kind: z.literal('arrow'),
      from: PointSchema,
      to: PointSchema,
      stroke: StrokeSchema.extend({ width: px.gt(0) }),
      head: px.optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('path'),
      points: z.array(PointSchema).min(2).max(5000),
      stroke: StrokeSchema,
      closed: z.boolean().optional(),
      fill: ColorSchema.optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('text'),
      rect: RectSchema,
      text: z.string().max(10_000),
      font: z.string().min(1),
      size: px.gt(0),
      color: ColorSchema,
      align: z.enum(['left', 'center', 'right']).optional(),
      lineHeight: z.number().gt(0).max(10).optional(),
      background: ColorSchema.optional(),
      padding: px.optional(),
      rotation: AreaRotationSchema.optional(),
    })
    .strict(),
]);

const base = operationBaseShape;

export const annotateAdd = defineOperation<AnnotateDoc, AnnotateAddOp>({
  type: 'annotate.add',
  schema: z
    .object({
      type: z.literal('annotate.add'),
      ...base,
      shape: ShapeSchema,
      shapeId: z.string().min(1).optional(),
    })
    .strict(),
  reduce: (slice, op) => {
    const id = op.shapeId ?? op.id;
    return { shapes: [...slice.shapes.filter((s) => s.id !== id), { id, shape: op.shape }] };
  },
});
export const annotateUpdate = defineOperation<AnnotateDoc, AnnotateUpdateOp>({
  type: 'annotate.update',
  schema: z
    .object({
      type: z.literal('annotate.update'),
      ...base,
      shapeId: z.string().min(1),
      shape: ShapeSchema,
    })
    .strict(),
  reduce: (slice, op) => ({
    shapes: slice.shapes.map((s) => (s.id === op.shapeId ? { id: s.id, shape: op.shape } : s)),
  }),
});
export const annotateRemove = defineOperation<AnnotateDoc, AnnotateRemoveOp>({
  type: 'annotate.remove',
  schema: z
    .object({ type: z.literal('annotate.remove'), ...base, shapeId: z.string().min(1) })
    .strict(),
  reduce: (slice, op) => ({ shapes: slice.shapes.filter((s) => s.id !== op.shapeId) }),
});
export const annotateReorder = defineOperation<AnnotateDoc, AnnotateReorderOp>({
  type: 'annotate.reorder',
  schema: z
    .object({
      type: z.literal('annotate.reorder'),
      ...base,
      order: z.array(z.string().min(1)).max(10_000),
    })
    .strict(),
  reduce: (slice, op) => {
    const byId = new Map(slice.shapes.map((s) => [s.id, s]));
    // An id named twice keeps its first place: a shape is drawn once.
    const ordered = [...new Set(op.order)]
      .map((id) => byId.get(id))
      .filter((s): s is Annotation => s !== undefined);
    const rest = slice.shapes.filter((s) => !op.order.includes(s.id));
    return { shapes: [...ordered, ...rest] };
  },
});
export const annotateClear = defineOperation<AnnotateDoc, AnnotateClearOp>({
  type: 'annotate.clear',
  schema: z.object({ type: z.literal('annotate.clear'), ...base }).strict(),
  reduce: () => ({ shapes: [] }),
});

/** Font ids referenced by a document slice, for pre-loading. */
export function fontsUsed(doc: AnnotateDoc): string[] {
  return [...new Set(doc.shapes.flatMap((s) => (s.shape.kind === 'text' ? [s.shape.font] : [])))];
}

export type AnnotateKind = Shape['kind'];

const hex = HexColorSchema;
const range = z
  .object({ min: z.number().positive(), max: z.number().positive(), step: z.number().positive() })
  .strict()
  .refine((r) => r.min < r.max, 'min must be below max');
export const AnnotateOptionsSchema = z
  .object({
    shapes: z.array(z.enum(['rect', 'ellipse', 'line', 'arrow', 'path', 'text'])).min(1),
    palette: z.array(hex),
    defaultStroke: z.object({ color: hex, width: z.number().positive() }).strict(),
    widthRange: range,
    fonts: z.array(AssetOptionSchema).min(1),
    defaultText: z.string(),
    fill: z.boolean(),
    sizeRange: range,
    enforce: z.boolean(),
    transform: z.boolean(),
  })
  .strict()
  .superRefine((o, ctx) => {
    // With enforce, the stroke a new shape starts with must pass validate.
    if (!o.enforce) return;
    const w = o.widthRange;
    requireInRange(
      ctx,
      o.defaultStroke.width,
      w,
      ['defaultStroke', 'width'],
      `must stay within widthRange ${w.min}..${w.max} with enforce`,
    );
    if (o.palette.length > 0 && !inPalette(o.palette, colorFromHex(o.defaultStroke.color)))
      ctx.addIssue({
        code: 'custom',
        path: ['defaultStroke', 'color'],
        message: 'must be in palette with enforce',
      });
  });

/**
 * `shapes`: tools offered, in order. `palette`: hex swatches (empty shows the
 * free picker only). `defaultStroke`: colour and width a new shape starts
 * with. `fonts`: font assets offered for text, the first is the default.
 * `defaultText`: text a new text shape starts with (empty uses the locale
 * default). `fill`: allow filled rectangles, ellipses and paths, and
 * text backgrounds. `sizeRange`: font
 * size bounds in source px. `enforce`: reject shapes, fonts, sizes, widths and palette colours outside the options.
 * `transform`: offer handles to resize and turn a shape after it is drawn; with `enforce`, reject turned shapes when off.
 */
export type AnnotateOptions = z.infer<typeof AnnotateOptionsSchema>;

export const ANNOTATE_DEFAULT_OPTIONS: AnnotateOptions = {
  shapes: ['rect', 'ellipse', 'line', 'arrow', 'path', 'text'],
  palette: [],
  defaultStroke: { color: '#ff3b30', width: 4 },
  widthRange: { min: 1, max: 64, step: 1 },
  fonts: [{ ...DEFAULT_FONT, label: 'Roboto' }],
  defaultText: '',
  fill: true,
  sizeRange: { min: 6, max: 200, step: 1 },
  enforce: false,
  transform: true,
};

/** `#rrggbb` or `#rrggbbaa` → 0..1 colour. The same as `colorFromHex` of the plugin SDK. */
export const colorFromHex: (h: string) => Color = sdkColorFromHex;

export const annotatePlugin = definePlugin({
  id: 'annotate',
  version: 1,
  operations: [annotateAdd, annotateUpdate, annotateRemove, annotateReorder, annotateClear],
  initialDocument: { shapes: [] } as AnnotateDoc,
  stage: { name: 'annotate', order: 300 },
  toPlan: (doc) => (doc.shapes.length === 0 ? null : { shapes: doc.shapes.map((s) => s.shape) }),
  kernel: { kind: 'core' },
  assets: (options: AnnotateOptions) =>
    options.fonts.map(({ label: _label, ...asset }) => asset as AssetDeclaration),
  options: {
    schema: AnnotateOptionsSchema,
    defaults: ANNOTATE_DEFAULT_OPTIONS,
    describe: {
      shapes: 'Shape tools offered, in order.',
      palette: 'Hex swatches for strokes and fills; empty shows the free picker only.',
      defaultStroke: 'Colour and width a new shape starts with.',
      widthRange: 'Bounds and step of the stroke width slider.',
      fonts: 'Font assets offered for text: { id, hash, url?, label? }; the first is the default.',
      defaultText: 'Text a new text shape starts with; empty uses the locale default.',
      fill: 'Allow filled rectangles, ellipses and paths, and text backgrounds.',
      sizeRange: 'Font size bounds for text, in source px.',
      enforce:
        'Reject shapes, fonts, sizes, widths and (with a palette) colours outside the options.',
      transform:
        'Handles to resize and turn a shape after it is drawn; a turned rect, ellipse or text carries rotation. Off with enforce, a turned shape is rejected.',
    },
  },
  validate: (op, { options }) => {
    if ((op.type !== 'annotate.add' && op.type !== 'annotate.update') || !options.enforce)
      return null;
    const shape = (op as AnnotateAddOp | AnnotateUpdateOp).shape;
    if (!options.shapes.includes(shape.kind)) return `shape "${shape.kind}" is not offered`;
    if (
      !options.transform &&
      'rotation' in shape &&
      shape.rotation !== undefined &&
      Math.abs(shape.rotation) > 1e-9
    )
      return 'turning shapes is disabled';
    // A text background is a fill behind the text.
    const fill =
      shape.kind === 'text' ? shape.background : 'fill' in shape ? shape.fill : undefined;
    if (!options.fill && fill !== undefined) return 'filled shapes are disabled';
    const stroke = 'stroke' in shape ? shape.stroke : undefined;
    const w = options.widthRange;
    if (stroke && !withinRange(stroke.width, w))
      return `stroke width must stay within ${w.min}..${w.max}`;
    if (shape.kind === 'text') {
      if (!options.fonts.some((f) => f.id === shape.font))
        return `font "${shape.font}" is not offered`;
      const s = options.sizeRange;
      if (!withinRange(shape.size, s)) return `font size must stay within ${s.min}..${s.max}`;
    }
    if (options.palette.length > 0) {
      const colors: Color[] = [];
      if (stroke) colors.push(stroke.color);
      if (fill) colors.push(fill);
      if (shape.kind === 'text') colors.push(shape.color);
      for (const c of colors)
        if (!inPalette(options.palette, c)) return 'colour is not in the palette';
    }
    return null;
  },
});
