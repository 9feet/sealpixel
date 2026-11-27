import type { Rect } from '@sealpixel/core';
import { z } from 'zod';

/** A point normalised to the image, `[x, y]`. */
export type AreaPoint = [number, number];

/**
 * A filled area in normalised image coordinates, shared by plugins that cover
 * or fill a part of the image (redact, annotate).
 *
 * - `rect`: the rectangle `rect`.
 * - `ellipse`: the ellipse inscribed in `rect`.
 * - `path`: a closed polygon of at least three points.
 *
 * `rotation` turns a rect or an ellipse about the centre of `rect`, in
 * radians, clockwise on screen. The turn applies in source pixels, so a turned
 * rectangle stays a rectangle on a source that is not square. Absent means 0.
 * The turn lies within -2π..2π ({@link MAX_AREA_ROTATION}).
 */
export type Area =
  | { kind: 'rect'; rect: Rect; rotation?: number | undefined }
  | { kind: 'ellipse'; rect: Rect; rotation?: number | undefined }
  | { kind: 'path'; points: AreaPoint[] };

/** The kinds of {@link Area}. */
export type AreaKind = Area['kind'];

/** Most points a `path` area may have. */
export const MAX_AREA_POINTS = 2000;

/**
 * Largest turn of a rect or an ellipse, either way, in radians: one full
 * turn. The render core rejects a larger one, because it takes the angle as
 * a 32-bit float and would draw another angle than the polygon it records.
 */
export const MAX_AREA_ROTATION = 2 * Math.PI;

const unit = z.number().min(0).max(1);
const AreaRectSchema = z
  .object({ x: unit, y: unit, width: z.number().gt(0).max(1), height: z.number().gt(0).max(1) })
  .strict();
/** A turn within {@link MAX_AREA_ROTATION} either way. */
export const AreaRotationSchema = z.number().min(-MAX_AREA_ROTATION).max(MAX_AREA_ROTATION);

/**
 * Runtime schema of an {@link Area} inside the image: `x` and `y` in 0..1,
 * `width` and `height` in (0, 1], a rotation within -2π..2π, and 3 to
 * {@link MAX_AREA_POINTS} points in 0..1 for a path. The render core accepts
 * the same ranges.
 */
export const AreaSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('rect'),
      rect: AreaRectSchema,
      rotation: AreaRotationSchema.optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('ellipse'),
      rect: AreaRectSchema,
      rotation: AreaRotationSchema.optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('path'),
      points: z
        .array(z.tuple([unit, unit]))
        .min(3)
        .max(MAX_AREA_POINTS),
    })
    .strict(),
]);

/**
 * The area as the render plan takes it: a rotation of 0 is left out, so the
 * plan of an unturned area is the same as before the field existed.
 */
export function areaToPlan(area: Area): Area {
  if (area.kind === 'path') return { kind: 'path', points: area.points };
  return area.rotation
    ? { kind: area.kind, rect: area.rect, rotation: area.rotation }
    : { kind: area.kind, rect: area.rect };
}
