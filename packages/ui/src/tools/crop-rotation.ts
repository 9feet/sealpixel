/**
 * What the crop rectangle does when the angle changes.
 *
 * The crop rect is normalised to the bounding box of the *rotated* image, not
 * to the image (the core sizes the output as rect × rotated box). Left alone,
 * a rect therefore covers more pixels the further the image is turned, and a
 * rect that touches the box's edge takes in area outside the turned image.
 * The functions here decide the rect a change of angle should write, so
 * the log still gets a plain `crop.set` with `rect` and `rotation`:
 *
 * - `turnAboutFrame`: the slider and a turn by a drag. The image turns about
 *   the centre of the frame. The frame keeps its size in pixels; then it
 *   shrinks about its centre, aspect kept, until every corner is inside the
 *   image.
 *   Where the frame may leave the image, it shrinks only when the box of the
 *   turned image has no room for it.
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

/** True for a whole number of quarter turns: the box is the image then. */
export function isStraight(angle: number): boolean {
  return Math.abs(Math.sin(2 * angle)) < 1e-9;
}

/**
 * The rect for a new angle when the image turns about the centre of the
 * frame: the source pixel under the frame centre stays there, and the frame
 * keeps its size in pixels. With `constrain` the frame then shrinks about its
 * centre until it lies inside the turned image, `margin` pixels in. An image
 * that is not at an angle has no anti-aliased border, so it needs no margin
 * and the frame can be the whole image again. Without `constrain` the frame
 * shrinks about its centre only as far as the box of the turned image needs,
 * because the edit log takes no rect outside the box.
 *
 * A caller that keeps the rect from before a run of turns, and starts each
 * turn from it, gets the old size back when the angle returns.
 */
export function turnAboutFrame(
  rect: Rect,
  from: number,
  to: number,
  image: Size,
  constrain = true,
  margin = 1,
): Rect {
  const b0 = rotatedBox(image, from);
  const b1 = rotatedBox(image, to);
  const pw = rect.width * b0.width;
  const ph = rect.height * b0.height;
  const ox = (rect.x + rect.width / 2) * b0.width - b0.width / 2;
  const oy = (rect.y + rect.height / 2) * b0.height - b0.height / 2;
  // The offset of the frame centre from the image centre turns with the image.
  const cos = Math.cos(to - from);
  const sin = Math.sin(to - from);
  const frame = { x: ox * cos - oy * sin, y: ox * sin + oy * cos, width: pw, height: ph };
  if (constrain) return boxRect(fitInside(frame, to, image, isStraight(to) ? 0 : margin), b1);
  const scale = Math.max(
    0,
    Math.min(
      1,
      (b1.width / 2 - Math.abs(frame.x)) / (pw / 2),
      (b1.height / 2 - Math.abs(frame.y)) / (ph / 2),
    ),
  );
  return boxRect({ ...frame, width: pw * scale, height: ph * scale }, b1);
}

/**
 * The largest centred rect with `aspect` (width / height in pixels),
 * normalised to the box of the image turned by `angle`. With `constrain` it
 * lies inside the turned image; without, inside the box. A null aspect gives
 * the whole box where the box is allowed or is the image, and the ratio of
 * the image otherwise.
 */
export function largestInside(
  aspect: number | null,
  angle: number,
  image: Size,
  constrain = true,
): Rect {
  const b = rotatedBox(image, angle);
  const whole = !constrain || isStraight(angle);
  if (aspect === null && whole) return { x: 0, y: 0, width: 1, height: 1 };
  const upright = Math.abs(Math.cos(angle)) >= Math.abs(Math.sin(angle));
  const a = aspect ?? (upright ? image.width / image.height : image.height / image.width);
  if (whole) {
    const width = Math.min(b.width, b.height * a);
    return boxRect({ x: 0, y: 0, width, height: width / a }, b);
  }
  // Larger than any image, so `fitInside` has only to shrink it.
  const big = 4 * (image.width + image.height);
  return boxRect(fitInside({ x: 0, y: 0, width: big * a, height: big }, angle, image, 1), b);
}

/** A frame given by its centre offset and size in pixels, normalised to `box`. */
function boxRect(frame: { x: number; y: number; width: number; height: number }, box: Size): Rect {
  // The edit log takes no rect that starts below 0 or ends after 1, and a
  // division can leave a rounding error.
  const x = Math.max(0, (box.width / 2 + frame.x - frame.width / 2) / box.width);
  const y = Math.max(0, (box.height / 2 + frame.y - frame.height / 2) / box.height);
  return {
    x,
    y,
    width: Math.min(frame.width / box.width, 1 - x),
    height: Math.min(frame.height / box.height, 1 - y),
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
