import type { Geometry } from '@sealpixel/core';

/** SVG-style affine: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Affine = [number, number, number, number, number, number];

export const IDENTITY: Affine = [1, 0, 0, 1, 0, 0];

/** `outer ∘ inner`: applies `inner` first. */
export function compose(outer: Affine, inner: Affine): Affine {
  const [a1, b1, c1, d1, e1, f1] = outer;
  const [a2, b2, c2, d2, e2, f2] = inner;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

export function apply(m: Affine, x: number, y: number): { x: number; y: number } {
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
}

export function invert(m: Affine): Affine {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  if (!det) return IDENTITY;
  const ia = d / det;
  const ib = -b / det;
  const ic = -c / det;
  const id = a / det;
  return [ia, ib, ic, id, -(ia * e + ic * f), -(ib * e + id * f)];
}

/** Uniform scale factor of the affine (√|det|): source px per preview px. */
export function scaleOf(m: Affine): number {
  return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
}

export function sameAffine(a: Affine | null, b: Affine | null, eps = 1e-6): boolean {
  if (!a || !b) return a === b;
  return a.every((v, i) => Math.abs(v - (b[i] as number)) < eps);
}

/**
 * Maps preview (working copy output) pixels of the rendered log back to logical
 * source pixels, walking the stage geometry in reverse. Crop supplies its
 * inverse affine, resize a scale or (with cover) a source rectangle; every
 * other stage keeps its size. The stage uses it to keep the same source
 * region in view when the preview switches between cropped and uncropped.
 */
export function previewToSource(g: Geometry): Affine {
  let m: Affine = IDENTITY;
  for (const s of [...g.stages].reverse()) {
    let step: Affine;
    if (s.transform) step = s.transform as Affine;
    else if (s.cropRect) {
      const [x, y, w, h] = s.cropRect;
      step = [w / s.actualOut.width, 0, 0, h / s.actualOut.height, x, y];
    } else if (s.actualIn.width !== s.actualOut.width || s.actualIn.height !== s.actualOut.height) {
      step = [
        s.actualIn.width / s.actualOut.width,
        0,
        0,
        s.actualIn.height / s.actualOut.height,
        0,
        0,
      ];
    } else continue;
    m = compose(step, m);
  }
  const k = 1 / (g.scale || 1);
  return compose([k, 0, 0, k, 0, 0], m);
}

/** How the stage turns a preview so that it has the orientation of the output. */
export interface ViewTurn {
  /** Preview pixels to the pixels of the box around the turned preview. */
  toBox: Affine;
  /** The size of that box, in preview pixels. */
  width: number;
  height: number;
  /** The angle that the x axis of the screen has in the preview, in radians. */
  axis: number;
  /** True when the turn has a flip. */
  mirrored: boolean;
}

/**
 * The turn and the flip between a preview that a tool shows in place of the
 * output (for example the image before the crop) and the output itself. The
 * stage applies it, so that the picture has the same orientation in every
 * tool. Null when the two have the same orientation.
 */
export function viewTurn(output: Geometry, view: Geometry, w: number, h: number): ViewTurn | null {
  if (output === view || !w || !h) return null;
  const m = compose(invert(previewToSource(output)), previewToSource(view));
  const mirrored = m[0] * m[3] - m[1] * m[2] < 0;
  const angle = Math.atan2(m[1], m[0]);
  if (!mirrored && Math.abs(angle) < 1e-6) return null;
  // A quarter turn gives a box of whole pixels.
  const round = (v: number) => (Math.abs(v - Math.round(v)) < 1e-9 ? Math.round(v) : v);
  const cos = round(Math.cos(angle));
  const sin = round(Math.sin(angle));
  const s = mirrored ? -1 : 1;
  const xs = [0, cos * w, -s * sin * h, cos * w - s * sin * h];
  const ys = [0, sin * w, s * cos * h, sin * w + s * cos * h];
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  return {
    toBox: [cos, sin, -s * sin, s * cos, -x0, -y0],
    width: Math.max(...xs) - x0,
    height: Math.max(...ys) - y0,
    axis: Math.atan2(-s * sin, cos),
    mirrored,
  };
}

/** A vector on the screen as the vector it is in the preview. The length stays. */
export function screenVector(turn: ViewTurn | null, dx: number, dy: number): [number, number] {
  if (!turn) return [dx, dy];
  const [a, b, c, d] = invert([turn.toBox[0], turn.toBox[1], turn.toBox[2], turn.toBox[3], 0, 0]);
  return [a * dx + c * dy, b * dx + d * dy];
}
