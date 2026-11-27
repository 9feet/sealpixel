import type { AssetDeclaration, Color, OperationBase, SourcePx } from '@sealpixel/core';
import {
  AssetOptionSchema,
  ColorChannelSchema,
  ColorSchema,
  defineOperation,
  definePlugin,
  operationBaseShape,
  requireInRange,
  withinRange,
} from '@sealpixel/plugin-sdk';
import { z } from 'zod';

export type Anchor = 'tl' | 'tc' | 'tr' | 'cl' | 'c' | 'cr' | 'bl' | 'bc' | 'br';
export type WatermarkSource =
  | { kind: 'asset'; asset: string }
  | { kind: 'text'; text: string; font: string; color: Color };
export interface Tile {
  gapX: SourcePx;
  gapY: SourcePx;
  rotation: number;
}
export interface Watermark {
  source: WatermarkSource;
  anchor: Anchor;
  margin: SourcePx;
  /** Stamp width (image) or font size (text) as a fraction of the image width. */
  scale: number;
  opacity: number;
  tile: Tile | null;
}
export interface WatermarkDoc {
  watermark: Watermark | null;
}

export interface WatermarkSetOp extends OperationBase<'watermark.set'> {
  source?: WatermarkSource | undefined;
  anchor?: Anchor | undefined;
  margin?: SourcePx | undefined;
  scale?: number | undefined;
  opacity?: number | undefined;
  tile?: Tile | null | undefined;
}
export type WatermarkClearOp = OperationBase<'watermark.clear'>;

declare module '@sealpixel/core' {
  interface OperationRegistry {
    'watermark.set': WatermarkSetOp;
    'watermark.clear': WatermarkClearOp;
  }
  interface DocumentRegistry {
    watermark: WatermarkDoc;
  }
}

const channel = ColorChannelSchema;
const px = z.number().finite().min(0).max(4096);
export const SourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('asset'), asset: z.string().min(1) }).strict(),
  z
    .object({
      kind: z.literal('text'),
      text: z.string().min(1).max(500),
      font: z.string().min(1),
      color: ColorSchema,
    })
    .strict(),
]);
const TileSchema = z.object({ gapX: px, gapY: px, rotation: z.number().finite() }).strict();
const base = operationBaseShape;

export const DEFAULT_WATERMARK: Omit<Watermark, 'source'> = {
  anchor: 'br',
  margin: 16,
  scale: 0.2,
  opacity: 0.6,
  tile: null,
};

export const watermarkSet = defineOperation<WatermarkDoc, WatermarkSetOp>({
  type: 'watermark.set',
  schema: z
    .object({
      type: z.literal('watermark.set'),
      ...base,
      source: SourceSchema.optional(),
      anchor: z.enum(['tl', 'tc', 'tr', 'cl', 'c', 'cr', 'bl', 'bc', 'br']).optional(),
      margin: px.optional(),
      scale: z.number().gt(0).max(4).optional(),
      opacity: channel.optional(),
      tile: TileSchema.nullable().optional(),
    })
    .strict(),
  reduce: (slice, op) => {
    const source = op.source ?? slice.watermark?.source;
    if (!source) return slice;
    const prev = slice.watermark ?? { source, ...DEFAULT_WATERMARK };
    return {
      watermark: {
        source,
        anchor: op.anchor ?? prev.anchor,
        margin: op.margin ?? prev.margin,
        scale: op.scale ?? prev.scale,
        opacity: op.opacity ?? prev.opacity,
        tile: op.tile === undefined ? prev.tile : op.tile,
      },
    };
  },
});
export const watermarkClear = defineOperation<WatermarkDoc, WatermarkClearOp>({
  type: 'watermark.clear',
  schema: z.object({ type: z.literal('watermark.clear'), ...base }).strict(),
  reduce: () => ({ watermark: null }),
});

const ANCHORS = ['tl', 'tc', 'tr', 'cl', 'c', 'cr', 'bl', 'bc', 'br'] as const;
const unitRange = z
  .object({
    min: z.number().min(0).max(1),
    max: z.number().min(0).max(1),
    step: z.number().positive(),
  })
  .strict()
  .refine((r) => r.min < r.max, 'min must be below max');
export const WatermarkOptionsSchema = z
  .object({
    defaults: z
      .object({
        source: SourceSchema.optional(),
        anchor: z.enum(ANCHORS).optional(),
        margin: px.optional(),
        scale: z.number().gt(0).max(1).optional(),
        opacity: z.number().min(0).max(1).optional(),
        tile: TileSchema.nullable().optional(),
      })
      .strict(),
    lock: z.boolean(),
    anchors: z.array(z.enum(ANCHORS)).min(1),
    text: z.boolean(),
    image: z.boolean(),
    /** Image assets offered as watermarks. */
    assets: z.array(AssetOptionSchema),
    scaleRange: unitRange,
    opacityRange: unitRange,
    enforce: z.boolean(),
  })
  .strict()
  .refine((o) => !o.lock || o.defaults.source !== undefined, 'lock requires defaults.source')
  .refine((o) => o.text || o.image, 'at least one of text or image must be allowed')
  .superRefine((o, ctx) => {
    // With enforce, the watermark built from the defaults must pass validate: it is the
    // initial op. A set that starts a new watermark fills the fields it does not name
    // from DEFAULT_WATERMARK, not from these defaults; validate checks that state too.
    if (!o.enforce) return;
    const issue = (key: string, message: string) =>
      ctx.addIssue({ code: 'custom', path: ['defaults', key], message });
    const kind = o.defaults.source?.kind;
    if ((kind === 'text' && !o.text) || (kind === 'asset' && !o.image))
      issue('source', `a ${kind === 'text' ? 'text' : 'image'} watermark is not allowed`);
    const anchor = o.defaults.anchor ?? DEFAULT_WATERMARK.anchor;
    if (!o.anchors.includes(anchor))
      issue('anchor', `"${anchor}" is not in anchors; set defaults.anchor to an offered anchor`);
    const scale = o.defaults.scale ?? DEFAULT_WATERMARK.scale;
    requireInRange(
      ctx,
      scale,
      o.scaleRange,
      ['defaults', 'scale'],
      `${scale} must stay within scaleRange ${o.scaleRange.min}..${o.scaleRange.max}`,
    );
    const opacity = o.defaults.opacity ?? DEFAULT_WATERMARK.opacity;
    requireInRange(
      ctx,
      opacity,
      o.opacityRange,
      ['defaults', 'opacity'],
      `${opacity} must stay within opacityRange ${o.opacityRange.min}..${o.opacityRange.max}`,
    );
  });

/**
 * `defaults`: values a new watermark starts with; with `source` the tool
 * starts with that watermark applied. `lock`: the watermark is fixed:
 * deviating sets and clears are rejected and export or server render fail
 * while it is missing (requires `defaults.source`). `anchors`: anchors
 * offered. `text` / `image`: allow text or image watermarks. `assets`: image
 * assets offered. `scaleRange`: slider bounds; `opacityRange`: accepted opacities
 * (the opacity itself comes from `defaults.opacity`, there is no slider).
 * `enforce`: reject sets outside `anchors`, `text` / `image`, `scaleRange` and
 * `opacityRange`; without it these options only shape the tool.
 */
export type WatermarkOptions = z.infer<typeof WatermarkOptionsSchema>;

export const WATERMARK_DEFAULT_OPTIONS: WatermarkOptions = {
  defaults: {},
  lock: false,
  anchors: [...ANCHORS],
  text: true,
  image: true,
  assets: [],
  scaleRange: { min: 0.02, max: 1, step: 0.01 },
  opacityRange: { min: 0, max: 1, step: 0.01 },
  enforce: false,
};

/** The full watermark a locked or defaulted editor applies, or null without `defaults.source`. */
export function watermarkFromOptions(options: WatermarkOptions): Watermark | null {
  const { source, ...rest } = options.defaults;
  if (!source) return null;
  return { ...DEFAULT_WATERMARK, ...stripUndefinedKeys(rest), source } as Watermark;
}
function stripUndefinedKeys<T extends object>(v: T): T {
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined)) as T;
}
/** Structural equality with sorted keys, so reducer and options object key order do not matter. */
const canonical = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(canonical).join(',')}]`
    : v !== null && typeof v === 'object'
      ? `{${Object.keys(v as object)
          .sort()
          .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
          .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`)
          .join(',')}}`
      : JSON.stringify(v);
const sameJson = (a: unknown, b: unknown) => canonical(a) === canonical(b);

export const watermarkPlugin = definePlugin({
  id: 'watermark',
  version: 1,
  operations: [watermarkSet, watermarkClear],
  initialDocument: { watermark: null } as WatermarkDoc,
  stage: { name: 'watermark', order: 700 },
  toPlan: (doc) => {
    const w = doc.watermark;
    if (!w) return null;
    return {
      source: w.source,
      anchor: w.anchor,
      margin: w.margin,
      scale: w.scale,
      opacity: w.opacity,
      ...(w.tile ? { tile: w.tile } : {}),
    };
  },
  kernel: { kind: 'core' },
  assets: (options: WatermarkOptions) =>
    options.assets.map(({ label: _label, ...asset }) => asset as AssetDeclaration),
  options: {
    schema: WatermarkOptionsSchema,
    defaults: WATERMARK_DEFAULT_OPTIONS,
    describe: {
      defaults:
        'Values a new watermark starts with; with `source` the tool starts with it applied.',
      lock: 'Fix the watermark: deviating sets and clears are rejected, export needs it present.',
      anchors: 'Anchors offered.',
      text: 'Allow text watermarks.',
      image: 'Allow image watermarks.',
      assets: 'Image assets offered as watermarks: { id, hash, url?, label? }.',
      scaleRange: 'Bounds and step of the scale slider (fraction of the image width).',
      opacityRange:
        'Opacities accepted with enforce; the UI has no slider, defaults.opacity applies.',
      enforce:
        'Reject sets outside anchors, text / image, scaleRange and opacityRange. The lock applies without it.',
    },
  },
  initialOps: ({ options }) => {
    const w = watermarkFromOptions(options);
    return w ? [{ type: 'watermark.set', ...w } as Omit<WatermarkSetOp, 'id'>] : [];
  },
  validate: (op, { options, slice }) => {
    if (op.type === 'watermark.clear') return options.lock ? 'the watermark is locked' : null;
    if (op.type !== 'watermark.set') return null;
    const o = op as WatermarkSetOp;
    if (options.lock) {
      const locked = watermarkFromOptions(options);
      const { type: _t, id: _i, at: _a, ...patch } = o;
      const next = { ...(slice.watermark ?? locked), ...stripUndefinedKeys(patch) } as Watermark;
      return sameJson(next, locked) ? null : 'the watermark is locked';
    }
    if (!options.enforce) return null;
    // Check the watermark the reducer stores, not only the fields this op names. Without
    // a source the reducer stores nothing, so only the named fields are checked.
    const w: WatermarkSetOp | Watermark = watermarkSet.reduce(slice, o).watermark ?? o;
    if (w.source?.kind === 'text' && !options.text) return 'text watermarks are disabled';
    if (w.source?.kind === 'asset' && !options.image) return 'image watermarks are disabled';
    if (w.anchor !== undefined && !options.anchors.includes(w.anchor))
      return `anchor "${w.anchor}" is not offered`;
    const s = options.scaleRange;
    if (w.scale !== undefined && !withinRange(w.scale, s))
      return `scale must stay within ${s.min}..${s.max}`;
    const a = options.opacityRange;
    if (w.opacity !== undefined && !withinRange(w.opacity, a))
      return `opacity must stay within ${a.min}..${a.max}`;
    return null;
  },
  validateDocument: (slice, { options }) => {
    if (!options.lock) return null;
    return sameJson(slice.watermark, watermarkFromOptions(options))
      ? null
      : 'the locked watermark is missing or altered';
  },
});
