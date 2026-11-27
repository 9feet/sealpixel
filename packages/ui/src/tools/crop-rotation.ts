/**
 * What the crop rectangle does when the angle changes.
 *
 * The crop rect is normalised to the bounding box of the *rotated* image, not
 * to the image (the core sizes the output as rect × rotated box). Left alone,
 * a rect therefore covers more pixels the further the image is turned, and a
 * rect that touches the box's edge takes in area outside the turned image.
 * The two functions here decide the rect a change of angle should write, so
 * the log still gets a plain `crop.set` with `rect` and `rotation`:
 *
 * - `straighten`: the slider. The frame stays where it is on the stage and
 *   keeps its size in pixels while the image turns behind it; then it shrinks
 *   about its centre, aspect kept, until every corner is inside the image.
 * - `quarterTurn`: the ±90° buttons. The crop turns with the image, so the
 *   output is the previous output turned by a quarter.
 *
 * Positive angles turn clockwise on screen, as the core and CSS `rotate()` do.
 */
import type { Rect } from '@sealpixel/core';

export interface Size {
  width: number;
  height: number;
}

/** Bounding box of `size` rotated by `angle` radians, in the same units. */
export function rotatedBox(size: Size, angle: number): Size {
  const s = Math.abs(Math.sin(angle));
  const c = Math.abs(Math.cos(angle));
  return { width: size.width * c + size.height * s, height: size.width * s + size.height * c };
}

/**
 * The rect for a new angle: same frame on the stage, same size in pixels,
 * then — with `constrain` — fitted inside the turned image. `image` is the
 * source size in pixels; `margin` keeps the frame that far inside the image
 * edge, in pixels, so the anti-aliased border of the turned image never
 * enters the output.
 */
export function straighten(
  rect: Rect,
  from: number,
  to: number,
  image: Size,
  constrain = true,
  margin = 1,
): Rect {
  const b0 = rotatedBox(image, from);
  const b1 = rotatedBox(image, to);
  // The frame in pixels: size, and centre offset from the box centre, which
  // is the image centre in both boxes.
  const pw = rect.width * b0.width;
  const ph = rect.height * b0.height;
  const ox = (rect.x + rect.width / 2) * b0.width - b0.width / 2;
  const oy = (rect.y + rect.height / 2) * b0.height - b0.height / 2;
  const frame = { x: ox, y: oy, width: pw, height: ph };
  const fitted = constrain ? fitInside(frame, to, image, margin) : frame;
  return {
    x: (b1.width / 2 + fitted.x - fitted.width / 2) / b1.width,
    y: (b1.height / 2 + fitted.y - fitted.height / 2) / b1.height,
    width: fitted.width / b1.width,
    height: fitted.height / b1.height,
  };
}

/**
 * True when every corner of `rect` (normalised to the box of the image turned
 * by `angle`) lies inside the turned image, `margin` pixels in.
 */
export function insideImage(rect: Rect, angle: number, image: Size, margin = 1): boolean {
  const b = rotatedBox(image, angle);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const lx = image.width / 2 - margin;
  const ly = image.height / 2 - margin;
  for (const [u, v] of [
    [rect.x, rect.y],
    [rect.x + rect.width, rect.y],
    [rect.x, rect.y + rect.height],
    [rect.x + rect.width, rect.y + rect.height],
  ]) {
    const x = (u as number) * b.width - b.width / 2;
    const y = (v as number) * b.height - b.height / 2;
    if (Math.abs(x * cos + y * sin) > lx + 1e-9 || Math.abs(-x * sin + y * cos) > ly + 1e-9)
      return false;
  }
  return true;
}

/**
 * A drag that cannot take the frame out of the turned image. `apply` maps a
 * delta to the rect a free drag would give. The largest share of the delta
 * that stays inside is taken; from there each axis is extended on its own, so
 * the frame slides along the image edge instead of sticking to it. A frame
 * that starts outside is not held back: the user has to be able to bring it in.
 */
export function constrainDrag(
  apply: (dx: number, dy: number) => Rect,
  dx: number,
  dy: number,
  angle: number,
  image: Size,
  margin = 1,
): Rect {
  const ok = (r: Rect) => insideImage(r, angle, image, margin);
  const full = apply(dx, dy);
  if (ok(full) || !ok(apply(0, 0))) return full;
  // The largest t in [0, 1] for which f(t) is inside; f(0) is.
  const largest = (f: (t: number) => Rect) => {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2;
      if (ok(f(mid))) lo = mid;
      else hi = mid;
    }
    return lo;
  };
  const t = largest((s) => apply(s * dx, s * dy));
  const alongX = largest((s) => apply((t + s * (1 - t)) * dx, t * dy));
  const alongY = largest((s) => apply(t * dx, (t + s * (1 - t)) * dy));
  return alongX >= alongY
    ? apply((t + alongX * (1 - t)) * dx, t * dy)
    : apply(t * dx, (t + alongY * (1 - t)) * dy);
}

/**
 * The rotation in degrees split into whole quarter turns and the straightening
 * that remains, which lies within ±45°. The slider shows the straightening
 * only; the ±90° buttons own the quarters. Exactly ±45° belongs to two splits
 * (a quarter less and +45°, or a quarter more and −45°), so `shown`, the
 * straightening the slider showed last, breaks the tie: the slider stays at
 * the end the user put it on instead of jumping to the other.
 */
export function splitDegrees(deg: number, shown = 0): { quarters: number; fine: number } {
  let quarters = Math.round(deg / 90);
  let fine = deg - quarters * 90;
  const atEnd = Math.abs(Math.abs(fine) - 45) < 1e-9;
  if (atEnd && shown !== 0 && Math.sign(fine) !== Math.sign(shown)) {
    fine = -fine;
    quarters -= Math.sign(fine);
  }
  // `Math.round` of a small negative is −0; the sign carries nothing here.
  return { quarters: quarters + 0, fine };
}

/**
 * A quarter turn of the crop with the image. `dir` is +1 for clockwise. The
 * box's normalised coordinates turn with it: clockwise, a point (u, v)
 * becomes (1 − v, u).
 */
export function quarterTurn(rect: Rect, dir: 1 | -1): Rect {
  return dir === 1
    ? { x: 1 - (rect.y + rect.height), y: rect.x, width: rect.height, height: rect.width }
    : { x: rect.y, y: 1 - (rect.x + rect.width), width: rect.height, height: rect.width };
}

/**
 * A frame given as centre offset from the image centre and size, all in
 * pixels, moved and shrunk about its centre until it lies inside the image
 * turned by `angle`. Solved in the image's own frame: the four corners are
 * turned back by −angle and have to fall within ±width/2 and ±height/2.
 */
function fitInside(
  frame: { x: number; y: number; width: number; height: number },
  angle: number,
  image: Size,
  margin: number,
): { x: number; y: number; width: number; height: number } {
  const lx = Math.max(0, image.width / 2 - margin);
  const ly = Math.max(0, image.height / 2 - margin);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // Turn a screen offset back into the unturned image's frame.
  const back = (x: number, y: number) => ({ x: x * cos + y * sin, y: -x * sin + y * cos });
  const forth = (x: number, y: number) => ({ x: x * cos - y * sin, y: x * sin + y * cos });

  const hw = frame.width / 2;
  const hh = frame.height / 2;

  // The centre first. Inside the image, it stays and only the size gives —
  // the frame shrinks in place. Outside, no scale helps: the frame moves in
  // to where it fits whole, which is the image less the frame's own extent
  // in the image's frame.
  let a = back(frame.x, frame.y);
  if (Math.abs(a.x) > lx || Math.abs(a.y) > ly) {
    const ex = Math.abs(hw * cos) + Math.abs(hh * sin);
    const ey = Math.abs(hw * sin) + Math.abs(hh * cos);
    a = {
      x: clamp(a.x, -Math.max(0, lx - ex), Math.max(0, lx - ex)),
      y: clamp(a.y, -Math.max(0, ly - ey), Math.max(0, ly - ey)),
    };
  }
  const centre = forth(a.x, a.y);

  // Then the largest scale of the frame about that centre that keeps every
  // corner inside: each corner and axis is one linear bound on the scale.
  let scale = 1;
  for (const [sx, sy] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ] as const) {
    const b = back(sx * hw, sy * hh);
    for (const [pos, off, limit] of [
      [a.x, b.x, lx],
      [a.y, b.y, ly],
    ] as const) {
      if (off > 1e-12) scale = Math.min(scale, (limit - pos) / off);
      else if (off < -1e-12) scale = Math.min(scale, (-limit - pos) / off);
    }
  }
  scale = Math.max(0, scale);
  return { x: centre.x, y: centre.y, width: frame.width * scale, height: frame.height * scale };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
