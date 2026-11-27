import type { Color } from '@sealpixel/core';
import { z } from 'zod';

/**
 * The fields every operation carries: a non-empty `id` and an optional `at`
 * timestamp. Spread it into the object schema of an operation:
 *
 * ```ts
 * z.object({ type: z.literal('acme.set'), ...operationBaseShape, value: z.number() }).strict()
 * ```
 */
export const operationBaseShape = {
  id: z.string().min(1),
  at: z.number().optional(),
};

/** One colour channel, 0..1. */
export const ColorChannelSchema = z.number().min(0).max(1);

/** A {@link Color}: sRGB red, green, blue and alpha, each 0..1. */
export const ColorSchema = z.tuple([
  ColorChannelSchema,
  ColorChannelSchema,
  ColorChannelSchema,
  ColorChannelSchema,
]);

/** A colour option as `#rrggbb` or `#rrggbbaa`. */
export const HexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/, 'hex colour');

/**
 * Converts `#rrggbb` or `#rrggbbaa` to a {@link Color} in 0..1. Without an
 * alpha pair, alpha is 1. The input must match {@link HexColorSchema}.
 */
export function colorFromHex(hex: string): Color {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  const a = hex.length === 9 ? Number.parseInt(hex.slice(7, 9), 16) / 255 : 1;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, a];
}

/**
 * True when every channel of `a` and `b` differs by less than 1.5/255, so a
 * colour that went through 8-bit rounding still matches its swatch.
 */
export function sameColor(a: Color, b: Color): boolean {
  return a.every((v, i) => Math.abs(v - (b[i] as number)) < 1.5 / 255);
}

/** True when `color` is the {@link sameColor} as one of the hex swatches in `palette`. */
export function inPalette(palette: readonly string[], color: Color): boolean {
  return palette.some((hex) => sameColor(colorFromHex(hex), color));
}

/**
 * An asset that a host offers in plugin options (a font, a sticker, a
 * watermark image): `{ id, hash, url?, label? }`. `hash` is the lowercase
 * hex sha256 of the file. `label` is for the UI only.
 */
export const AssetOptionSchema = z
  .object({
    id: z.string().min(1),
    hash: z.string().regex(/^[0-9a-f]{64}$/),
    url: z.string().min(1).optional(),
    label: z.string().min(1).optional(),
  })
  .strict();

/** An asset option. See {@link AssetOptionSchema}. */
export type AssetOption = z.infer<typeof AssetOptionSchema>;

/** Inclusive bounds of a numeric option. */
export interface NumberRange {
  min: number;
  max: number;
}

/**
 * True when `value` lies in `range`, both bounds included. A tolerance of
 * 1e-9 lets a value that a float step put just outside a bound pass.
 */
export function withinRange(value: number, range: NumberRange): boolean {
  return value >= range.min - 1e-9 && value <= range.max + 1e-9;
}

/**
 * In a `superRefine` of an options schema: adds a custom issue at `path` with
 * `message` when the default `value` is not {@link withinRange} `range`.
 */
export function requireInRange(
  ctx: z.RefinementCtx,
  value: number,
  range: NumberRange,
  path: PropertyKey[],
  message: string,
): void {
  if (!withinRange(value, range)) ctx.addIssue({ code: 'custom', path, message });
}
