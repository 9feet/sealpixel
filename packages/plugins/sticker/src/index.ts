import type { AssetDeclaration, OperationBase, Rect } from '@sealpixel/core';
import {
  AssetOptionSchema,
  defineOperation,
  definePlugin,
  operationBaseShape,
} from '@sealpixel/plugin-sdk';
import { z } from 'zod';

export interface StickerItem {
  id: string;
  asset: string;
  /** Crop space, 0..1. */
  rect: Rect;
  rotation: number;
  opacity: number;
  flipX: boolean;
  flipY: boolean;
}
export interface StickerDoc {
  items: StickerItem[];
}

export interface StickerAddOp extends OperationBase<'sticker.add'> {
  asset: string;
  rect: Rect;
  rotation?: number | undefined;
  opacity?: number | undefined;
  flipX?: boolean | undefined;
  flipY?: boolean | undefined;
  itemId?: string | undefined;
}
export interface StickerUpdateOp extends OperationBase<'sticker.update'> {
  itemId: string;
  rect?: Rect | undefined;
  rotation?: number | undefined;
  opacity?: number | undefined;
  flipX?: boolean | undefined;
  flipY?: boolean | undefined;
}
export interface StickerRemoveOp extends OperationBase<'sticker.remove'> {
  itemId: string;
}
export type StickerClearOp = OperationBase<'sticker.clear'>;

declare module '@sealpixel/core' {
  interface OperationRegistry {
    'sticker.add': StickerAddOp;
    'sticker.update': StickerUpdateOp;
    'sticker.remove': StickerRemoveOp;
    'sticker.clear': StickerClearOp;
  }
  interface DocumentRegistry {
    sticker: StickerDoc;
  }
}

const num = z.number().finite();
const RectSchema = z
  .object({ x: num, y: num, width: z.number().gt(0), height: z.number().gt(0) })
  .strict();
const opacity = z.number().min(0).max(1);
const base = operationBaseShape;

export const stickerAdd = defineOperation<StickerDoc, StickerAddOp>({
  type: 'sticker.add',
  schema: z
    .object({
      type: z.literal('sticker.add'),
      ...base,
      asset: z.string().min(1),
      rect: RectSchema,
      rotation: num.optional(),
      opacity: opacity.optional(),
      flipX: z.boolean().optional(),
      flipY: z.boolean().optional(),
      itemId: z.string().min(1).optional(),
    })
    .strict(),
  reduce: (slice, op) => {
    const id = op.itemId ?? op.id;
    return {
      items: [
        ...slice.items.filter((i) => i.id !== id),
        {
          id,
          asset: op.asset,
          rect: op.rect,
          rotation: op.rotation ?? 0,
          opacity: op.opacity ?? 1,
          flipX: op.flipX ?? false,
          flipY: op.flipY ?? false,
        },
      ],
    };
  },
});
export const stickerUpdate = defineOperation<StickerDoc, StickerUpdateOp>({
  type: 'sticker.update',
  schema: z
    .object({
      type: z.literal('sticker.update'),
      ...base,
      itemId: z.string().min(1),
      rect: RectSchema.optional(),
      rotation: num.optional(),
      opacity: opacity.optional(),
      flipX: z.boolean().optional(),
      flipY: z.boolean().optional(),
    })
    .strict(),
  reduce: (slice, op) => ({
    items: slice.items.map((i) =>
      i.id === op.itemId
        ? {
            ...i,
            rect: op.rect ?? i.rect,
            rotation: op.rotation ?? i.rotation,
            opacity: op.opacity ?? i.opacity,
            flipX: op.flipX ?? i.flipX,
            flipY: op.flipY ?? i.flipY,
          }
        : i,
    ),
  }),
});
export const stickerRemove = defineOperation<StickerDoc, StickerRemoveOp>({
  type: 'sticker.remove',
  schema: z
    .object({ type: z.literal('sticker.remove'), ...base, itemId: z.string().min(1) })
    .strict(),
  reduce: (slice, op) => ({ items: slice.items.filter((i) => i.id !== op.itemId) }),
});
export const stickerClear = defineOperation<StickerDoc, StickerClearOp>({
  type: 'sticker.clear',
  schema: z.object({ type: z.literal('sticker.clear'), ...base }).strict(),
  reduce: () => ({ items: [] }),
});

export const StickerOptionsSchema = z
  .object({
    library: z.array(AssetOptionSchema),
    upload: z.boolean(),
    max: z.number().int().positive().nullable(),
    enforce: z.boolean(),
  })
  .strict();

/**
 * `library`: sticker images offered, `{ id, hash, url?, label? }`; ids are
 * referenced by `sticker.add` and hashes are verified. `upload`: allow
 * uploading images as stickers (off: only the library is accepted). `max`:
 * maximum number of stickers on one image, or null.
 */
export type StickerOptions = z.infer<typeof StickerOptionsSchema>;

export const STICKER_DEFAULT_OPTIONS: StickerOptions = {
  library: [],
  upload: true,
  max: null,
  enforce: false,
};

export const stickerPlugin = definePlugin({
  id: 'sticker',
  version: 1,
  operations: [stickerAdd, stickerUpdate, stickerRemove, stickerClear],
  initialDocument: { items: [] } as StickerDoc,
  stage: { name: 'sticker', order: 500 },
  toPlan: (doc) =>
    doc.items.length === 0 ? null : { items: doc.items.map(({ id: _id, ...rest }) => rest) },
  kernel: { kind: 'core' },
  assets: (options: StickerOptions) =>
    options.library.map(({ label: _label, ...asset }) => asset as AssetDeclaration),
  options: {
    schema: StickerOptionsSchema,
    defaults: STICKER_DEFAULT_OPTIONS,
    describe: {
      library: 'Sticker images offered: { id, hash, url?, label? }.',
      upload: 'Allow uploading images as stickers.',
      max: 'Maximum number of stickers on one image, or null.',
      enforce: 'Reject stickers outside the library (uploads off) or above max.',
    },
  },
  validate: (op, { options, slice }) => {
    if (op.type !== 'sticker.add' || !options.enforce) return null;
    const o = op as StickerAddOp;
    if (!options.upload && !options.library.some((s) => s.id === o.asset))
      return `sticker "${o.asset}" is not in the library and uploads are disabled`;
    if (options.max !== null && slice.items.length >= options.max)
      return `at most ${options.max} sticker(s) allowed`;
    return null;
  },
});
