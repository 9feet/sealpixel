/**
 * Resizing and turning a redaction region after it is drawn.
 *
 * A region is a rectangle, an ellipse or a path in normalised image space.
 * All are handled through one frame: centre, size and rotation about the
 * centre, in preview pixels, because a turn is only a turn in a space with
 * square pixels. A rectangle or an ellipse is its rect and its rotation. A
 * path of four points that form a rectangle, which an older log wrote for a
 * turned rectangle, is a frame with a rotation. Any other path is its bounding
 * box.
 *
 * What goes back into the log: a rectangle or an ellipse keeps its kind and
 * takes the frame's rect and `rotation`. A four-point rectangular path becomes
 * a `rect`. A freeform path keeps its points, mapped through the frame. A
 * turn that lands on a quarter is an unturned rect or ellipse again.
 */
import type { Rect } from '@sealpixel/core';

export type Region =
  | { kind: 'rect'; rect: Rect; rotation?: number | undefined }
  | { kind: 'ellipse'; rect: Rect; rotation?: number | undefined }
  | { kind: 'path'; points: [number, number][] };
export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

/** A region's frame in preview pixels. `rotation` is radians, clockwise on screen. */
export interface Frame {
  cx: number;
  cy: number;
  width: number;
  height: number;
  rotation: number;
}

type Px = [number, number];

const RIGHT_ANGLE = Math.PI / 2;

/** The frame of a region on a preview of `W` by `H` pixels. */
export function describe(region: Region, W: number, H: number): Frame {
  if (region.kind !== 'path') {
    const r = region.rect;
    return {
      cx: (r.x + r.width / 2) * W,
      cy: (r.y + r.height / 2) * H,
      width: r.width * W,
      height: r.height * H,
      rotation: region.rotation ?? 0,
    };
  }
  const pts: Px[] = region.points.map((p) => [p[0] * W, p[1] * H]);
  const rect = rectangleFrame(pts);
  if (rect) return rect;
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, width: x1 - x0, height: y1 - y0, rotation: 0 };
}

/**
 * The frame of four points that form a rectangle — equal opposite sides and a
 * right angle, within a thousandth — or null. The first edge sets the rotation.
 */
export function rectangleFrame(pts: readonly Px[]): Frame | null {
  if (pts.length !== 4) return null;
  const edge = (i: number): Px => {
    const a = pts[i] as Px;
    const b = pts[(i + 1) % 4] as Px;
    return [b[0] - a[0], b[1] - a[1]];
  };
  const e = [edge(0), edge(1), edge(2), edge(3)];
  const len = e.map((v) => Math.hypot(v[0], v[1]));
  const size = Math.max(len[0] as number, len[1] as number, 1);
  const tol = 1e-3 * size;
  if (Math.abs((len[0] as number) - (len[2] as number)) > tol) return null;
  if (Math.abs((len[1] as number) - (len[3] as number)) > tol) return null;
  const dot = (e[0] as Px)[0] * (e[1] as Px)[0] + (e[0] as Px)[1] * (e[1] as Px)[1];
  if (Math.abs(dot) > tol * size) return null;
  if ((len[0] as number) < 1e-9 || (len[1] as number) < 1e-9) return null;
  return {
    cx: pts.reduce((s, p) => s + p[0], 0) / 4,
    cy: pts.reduce((s, p) => s + p[1], 0) / 4,
    width: len[0] as number,
    height: len[1] as number,
    rotation: Math.atan2((e[0] as Px)[1], (e[0] as Px)[0]),
  };
}

/** The frame's corners in preview pixels: north-west, north-east, south-east, south-west. */
export function corners(f: Frame): Px[] {
  const cos = Math.cos(f.rotation);
  const sin = Math.sin(f.rotation);
  const hw = f.width / 2;
  const hh = f.height / 2;
  return (
    [
      [-hw, -hh],
      [hw, -hh],
      [hw, hh],
      [-hw, hh],
    ] as Px[]
  ).map(([x, y]) => [f.cx + x * cos - y * sin, f.cy + x * sin + y * cos]);
}

/**
 * A handle dragged by `dx`, `dy` preview pixels. The delta is taken in the
 * frame's own axes, so a corner of a turned box follows the pointer along its
 * turned edges; the opposite edge stays; neither side shrinks below `min`.
 */
export function resize(f: Frame, handle: ResizeHandle, dx: number, dy: number, min = 6): Frame {
  const cos = Math.cos(f.rotation);
  const sin = Math.sin(f.rotation);
  const lx = dx * cos + dy * sin;
  const ly = -dx * sin + dy * cos;
  let left = -f.width / 2;
  let right = f.width / 2;
  let top = -f.height / 2;
  let bottom = f.height / 2;
  if (handle.includes('w')) left = Math.min(left + lx, right - min);
  if (handle.includes('e')) right = Math.max(right + lx, left + min);
  if (handle.includes('n')) top = Math.min(top + ly, bottom - min);
  if (handle.includes('s')) bottom = Math.max(bottom + ly, top + min);
  const mx = (left + right) / 2;
  const my = (top + bottom) / 2;
  return {
    cx: f.cx + mx * cos - my * sin,
    cy: f.cy + mx * sin + my * cos,
    width: right - left,
    height: bottom - top,
    rotation: f.rotation,
  };
}

/** A rotation within `tolerance` of a quarter turn snaps to it, so a box can become a plain rectangle again. */
export function snapAngle(rotation: number, tolerance = (2 * Math.PI) / 180): number {
  const quarter = Math.round(rotation / RIGHT_ANGLE) * RIGHT_ANGLE;
  return Math.abs(rotation - quarter) <= tolerance ? quarter : rotation;
}

/** True when the rotation is a multiple of a quarter turn: the box is axis-aligned. */
export function isAxisAligned(rotation: number): boolean {
  const r = rotation / RIGHT_ANGLE;
  return Math.abs(r - Math.round(r)) < 1e-9;
}

/** Points in preview pixels, mapped from one frame into another: scaled along the old axes, turned to the new ones. */
export function mapPoints(pts: readonly Px[], from: Frame, to: Frame): Px[] {
  const cos0 = Math.cos(from.rotation);
  const sin0 = Math.sin(from.rotation);
  const cos1 = Math.cos(to.rotation);
  const sin1 = Math.sin(to.rotation);
  const sx = from.width > 0 ? to.width / from.width : 1;
  const sy = from.height > 0 ? to.height / from.height : 1;
  return pts.map((p) => {
    const x = p[0] - from.cx;
    const y = p[1] - from.cy;
    const lx = (x * cos0 + y * sin0) * sx;
    const ly = (-x * sin0 + y * cos0) * sy;
    return [to.cx + lx * cos1 - ly * sin1, to.cy + lx * sin1 + ly * cos1];
  });
}

/**
 * Points moved by `dx`, `dy` in unit space, the move shortened so that no
 * point leaves the unit square. Every point moves by the same amount: the
 * shape is kept and stops at the edge. A point already outside pins its axis.
 */
export function slide(pts: readonly Px[], dx: number, dy: number): Px[] {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const within = (d: number, lo: number, hi: number) =>
    lo > hi ? 0 : Math.min(hi, Math.max(lo, d));
  const mx = within(dx, -Math.min(...xs), 1 - Math.max(...xs));
  const my = within(dy, -Math.min(...ys), 1 - Math.max(...ys));
  return pts.map((p) => [p[0] + mx, p[1] + my]);
}

/**
 * The region a frame stands for, in normalised image space, given the region
 * it was made from and that region's frame. A rectangle or an ellipse takes
 * the frame's rect and `rotation`. A rectangular four-point path becomes a
 * `rect` the same way. A frame turned by a quarter is written unturned, with
 * width and height swapped, and a rotation of 0 is left out. A freeform path
 * keeps its points, mapped from the old frame into the new one. Null when a
 * corner or a point would leave the image: the caller keeps the last region
 * that fit.
 */
export function transformRegion(
  origin: Region,
  from: Frame,
  to: Frame,
  W: number,
  H: number,
): Region | null {
  const eps = 1e-9;
  const inside = ([x, y]: Px) => {
    const u = x / W;
    const v = y / H;
    return u >= -eps && u <= 1 + eps && v >= -eps && v <= 1 + eps;
  };
  const rectangular =
    origin.kind !== 'path' ||
    rectangleFrame(origin.points.map((p) => [p[0] * W, p[1] * H])) !== null;
  if (!rectangular) {
    const pts = mapPoints(
      (origin as { kind: 'path'; points: [number, number][] }).points.map((p) => [
        p[0] * W,
        p[1] * H,
      ]),
      from,
      to,
    );
    if (!pts.every(inside)) return null;
    return { kind: 'path', points: pts.map(([x, y]) => [clamp01(x / W), clamp01(y / H)]) };
  }
  if (!corners(to).every(inside)) return null;
  let { width, height, rotation } = to;
  if (isAxisAligned(rotation)) {
    if (Math.round(rotation / RIGHT_ANGLE) % 2 !== 0) [width, height] = [height, width];
    rotation = 0;
  } else {
    // One turn is the same turn: keep the angle within -180 to 180 degrees.
    rotation = Math.atan2(Math.sin(rotation), Math.cos(rotation));
  }
  const x = (to.cx - width / 2) / W;
  const y = (to.cy - height / 2) / H;
  // The rect itself must lie in the unit range the log accepts. A long box
  // turned near a quarter can reach past an edge with its unturned rect.
  if (x < -eps || y < -eps || width / W > 1 + eps || height / H > 1 + eps) return null;
  const rect = {
    x: clamp01(x),
    y: clamp01(y),
    width: Math.min(width / W, 1),
    height: Math.min(height / H, 1),
  };
  const kind = origin.kind === 'ellipse' ? 'ellipse' : 'rect';
  return rotation === 0 ? { kind, rect } : { kind, rect, rotation };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
