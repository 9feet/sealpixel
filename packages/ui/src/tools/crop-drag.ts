/**
 * What the crop frame does under the pointer and under the keys. All rects
 * are normalised to the stage (the box of the turned image). `aspect` is
 * width / height in pixels, and `stageAspect` converts it into normalised
 * units.
 */
import type { Rect } from '@sealpixel/core';

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export interface DragOptions {
  /** The frame grows and shrinks about its centre. */
  centre?: boolean;
  /** Smallest side, normalised: one value, or one for each axis. */
  min?: number | { x: number; y: number };
  /**
   * False keeps the frame on its side of the fixed point: it stops at the
   * smallest size. The keys use it, because each key step starts from the
   * rect of the step before, and a frame that turns over would walk.
   */
  turn?: boolean;
}

interface Limits {
  minX: number;
  minY: number;
  turn: boolean;
}

const DEFAULT_MIN = 0.001;

/** The direction of a handle on each axis: -1, 0 or 1. */
function direction(handle: ResizeHandle): { hx: -1 | 0 | 1; hy: -1 | 0 | 1 } {
  return {
    hx: handle.includes('w') ? -1 : handle.includes('e') ? 1 : 0,
    hy: handle.includes('n') ? -1 : handle.includes('s') ? 1 : 0,
  };
}

/**
 * The side of a fixed coordinate that a length goes to. The pointer picks it.
 * A side with less room than the smallest length is not taken.
 */
function side(anchor: number, pointer: number, min: number, fixed: -1 | 1 | null): -1 | 1 {
  if (fixed !== null) return fixed;
  const wanted = pointer < anchor ? -1 : 1;
  const room = wanted > 0 ? 1 - anchor : anchor;
  return room < min ? (-wanted as -1 | 1) : wanted;
}

/**
 * A rect from a fixed point to the pointer. The pointer may pass the fixed
 * point, which turns the rect over. Each side stops at the stage edge. With a
 * ratio the rect stops whole.
 */
function fromAnchor(
  ax: number,
  ay: number,
  mx: number,
  my: number,
  ratio: number | null,
  limits: Limits,
  hx: -1 | 1,
  hy: -1 | 1,
): Rect {
  const sx = side(ax, mx, limits.minX, limits.turn ? null : hx);
  const sy = side(ay, my, limits.minY, limits.turn ? null : hy);
  const roomX = sx > 0 ? 1 - ax : ax;
  const roomY = sy > 0 ? 1 - ay : ay;
  let w = Math.max(limits.minX, (mx - ax) * sx);
  let h = Math.max(limits.minY, (my - ay) * sy);
  if (ratio === null) {
    w = Math.min(w, roomX);
    h = Math.min(h, roomY);
  } else {
    w = Math.min(Math.max(w, h * ratio), roomX, roomY * ratio);
    h = w / ratio;
  }
  return { x: sx > 0 ? ax : ax - w, y: sy > 0 ? ay : ay - h, width: w, height: h };
}

/** A move by a normalised delta. The frame stops at the stage edge. */
export function moveRect(start: Rect, dx: number, dy: number): Rect {
  return {
    ...start,
    x: clamp(start.x + dx, 0, 1 - start.width),
    y: clamp(start.y + dy, 0, 1 - start.height),
  };
}

/**
 * A drag of a corner or an edge by a normalised delta.
 *
 * - A corner: the opposite corner stays. With a ratio, the longer pull wins.
 * - An edge: the opposite edge stays. With a ratio, the other axis follows,
 *   equally on both sides of the middle of the frame.
 * - `centre`: the centre stays, and the opposite side moves the other way.
 * - The pointer may pass the fixed side, which turns the frame over.
 */
export function dragRect(
  start: Rect,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  aspect: number | null,
  stageAspect: number,
  options: DragOptions = {},
): Rect {
  return onStage(resized(start, handle, dx, dy, aspect, stageAspect, options));
}

/**
 * A division by the ratio can leave a side a rounding error outside the
 * stage, and the edit log takes no rect that starts below 0.
 */
function onStage(r: Rect): Rect {
  const x = clamp(r.x, 0, 1);
  const y = clamp(r.y, 0, 1);
  return { x, y, width: Math.min(r.width, 1 - x), height: Math.min(r.height, 1 - y) };
}

function resized(
  start: Rect,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  aspect: number | null,
  stageAspect: number,
  options: DragOptions,
): Rect {
  const m = options.min ?? DEFAULT_MIN;
  const limits: Limits = {
    minX: typeof m === 'number' ? m : m.x,
    minY: typeof m === 'number' ? m : m.y,
    turn: options.turn ?? true,
  };
  const { minX, minY } = limits;
  const ratio = aspect === null ? null : aspect / stageAspect;
  const x0 = start.x;
  const y0 = start.y;
  const x1 = start.x + start.width;
  const y1 = start.y + start.height;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const { hx, hy } = direction(handle);
  const mx = (hx < 0 ? x0 : x1) + dx;
  const my = (hy < 0 ? y0 : y1) + dy;

  if (options.centre) {
    const limX = Math.min(cx, 1 - cx);
    const limY = Math.min(cy, 1 - cy);
    let hw = hx ? Math.max(minX / 2, Math.abs(mx - cx)) : start.width / 2;
    let hh = hy ? Math.max(minY / 2, Math.abs(my - cy)) : start.height / 2;
    if (ratio === null) {
      hw = Math.min(hw, limX);
      hh = Math.min(hh, limY);
    } else {
      if (hx && hy) hw = Math.max(hw, hh * ratio);
      else if (hy) hw = hh * ratio;
      hw = Math.min(hw, limX, limY * ratio);
      hh = hw / ratio;
    }
    return { x: cx - hw, y: cy - hh, width: hw * 2, height: hh * 2 };
  }

  if (hx && hy) {
    return fromAnchor(hx < 0 ? x1 : x0, hy < 0 ? y1 : y0, mx, my, ratio, limits, hx, hy);
  }

  if (hx) {
    const ax = hx < 0 ? x1 : x0;
    const s = side(ax, mx, minX, limits.turn ? null : hx);
    let w = Math.min(Math.max(minX, (mx - ax) * s), s > 0 ? 1 - ax : ax);
    if (ratio === null) return { x: s > 0 ? ax : ax - w, y: y0, width: w, height: y1 - y0 };
    w = Math.min(w, 2 * Math.min(cy, 1 - cy) * ratio);
    const h = w / ratio;
    return { x: s > 0 ? ax : ax - w, y: cy - h / 2, width: w, height: h };
  }
  const ay = hy < 0 ? y1 : y0;
  const s = side(ay, my, minY, limits.turn ? null : (hy as -1 | 1));
  let h = Math.min(Math.max(minY, (my - ay) * s), s > 0 ? 1 - ay : ay);
  if (ratio === null) return { x: x0, y: s > 0 ? ay : ay - h, width: x1 - x0, height: h };
  h = Math.min(h, (2 * Math.min(cx, 1 - cx)) / ratio);
  const w = h * ratio;
  return { x: cx - w / 2, y: s > 0 ? ay : ay - h, width: w, height: h };
}

/**
 * The ratio for a corner drag when the frame may turn from landscape to
 * portrait and back. The pointer picks the orientation: a pull that is wider
 * than tall, measured from the fixed point, gives landscape. An edge keeps
 * the ratio.
 */
export function orientedAspect(
  start: Rect,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  aspect: number,
  stageAspect: number,
  centre = false,
): number {
  const { hx, hy } = direction(handle);
  if (!hx || !hy) return aspect;
  const x1 = start.x + start.width;
  const y1 = start.y + start.height;
  const fx = centre ? start.x + start.width / 2 : hx < 0 ? x1 : start.x;
  const fy = centre ? start.y + start.height / 2 : hy < 0 ? y1 : start.y;
  const mx = (hx < 0 ? start.x : x1) + dx;
  const my = (hy < 0 ? start.y : y1) + dy;
  return pulledAspect(mx - fx, my - fy, aspect, stageAspect);
}

/**
 * The ratio in the orientation of a pull: wider than tall in pixels gives
 * landscape.
 */
export function pulledAspect(dx: number, dy: number, aspect: number, stageAspect: number): number {
  const landscape = Math.abs(dx) * stageAspect >= Math.abs(dy);
  return landscape ? Math.max(aspect, 1 / aspect) : Math.min(aspect, 1 / aspect);
}

/**
 * A new frame from the point where the pointer went down to the point where
 * it is. The first point is put on the stage. With a ratio, the longer pull
 * gives the size.
 */
export function newFrame(
  px: number,
  py: number,
  qx: number,
  qy: number,
  aspect: number | null,
  stageAspect: number,
  min: number | { x: number; y: number } = DEFAULT_MIN,
): Rect {
  const limits: Limits = {
    minX: typeof min === 'number' ? min : min.x,
    minY: typeof min === 'number' ? min : min.y,
    turn: true,
  };
  const ratio = aspect === null ? null : aspect / stageAspect;
  return onStage(fromAnchor(clamp(px, 0, 1), clamp(py, 0, 1), qx, qy, ratio, limits, 1, 1));
}

/**
 * A new size about the same centre. A size larger than the stage is cut to
 * it: each axis on its own, or with `keepRatio` both by the same factor.
 * The frame then moves in.
 */
export function resizeCentred(rect: Rect, width: number, height: number, keepRatio = false): Rect {
  let w = width;
  let h = height;
  if (keepRatio) {
    const k = Math.min(1, 1 / w, 1 / h);
    w *= k;
    h *= k;
  } else {
    w = Math.min(1, w);
    h = Math.min(1, h);
  }
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  return { x: clamp(cx - w / 2, 0, 1 - w), y: clamp(cy - h / 2, 0, 1 - h), width: w, height: h };
}

/** A new ratio for a frame: the same centre and the same area, then cut to the stage. */
export function refitAspect(rect: Rect, aspect: number, stageAspect: number): Rect {
  const ratio = aspect / stageAspect;
  const w = Math.sqrt(rect.width * rect.height * ratio);
  return resizeCentred(rect, w, w / ratio, true);
}

/** Portrait to landscape and back: width and height in pixels change places. */
export function swapOrientation(rect: Rect, stageAspect: number): Rect {
  return resizeCentred(rect, rect.height / stageAspect, rect.width * stageAspect, true);
}

/**
 * A key step on a handle, as a delta for `dragRect`. A key moves along one
 * axis. With a ratio, a corner then needs the step on the other axis too, or
 * the longer side would keep the frame as it is.
 */
export function keyDelta(
  handle: ResizeHandle,
  dx: number,
  dy: number,
  aspect: number | null,
  stageAspect: number,
): [number, number] {
  const { hx, hy } = direction(handle);
  if (aspect === null || !hx || !hy) return [dx, dy];
  const ratio = aspect / stageAspect;
  return dx !== 0 ? [dx, (hx * hy * dx) / ratio] : [hx * hy * dy * ratio, dy];
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
