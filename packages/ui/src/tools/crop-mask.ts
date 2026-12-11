import type { EditLog, Rect } from '@sealpixel/core';

/**
 * The preview transform of a tool that works in image space: the image before
 * crop and resize. The tools share this one function, so the editor sees that
 * a change between two of them does not change the view.
 */
export function beforeCrop(log: EditLog): EditLog {
  return {
    ...log,
    ops: [
      ...log.ops,
      { type: 'crop.reset', id: '__sealpixel_preview_crop__' },
      { type: 'resize.clear', id: '__sealpixel_preview_resize__' },
    ],
  };
}

export interface CropLike {
  mask?: 'none' | 'circle' | undefined;
  rotation: number;
  flipX: boolean;
  flipY: boolean;
  rect: Rect;
}

/**
 * The crop output mapped back into image pixels, as a polygon. Mirrors the
 * inverse affine in `crates/sealpixel-core/src/geometry.rs` (`crop_actual`):
 * out → bbox → centre → rotate(-r) → unflip → src.
 */
export function cropPolygon(c: CropLike, W: number, H: number): [number, number][] {
  const sin = Math.sin(c.rotation);
  const cos = Math.cos(c.rotation);
  const bw = W * Math.abs(cos) + H * Math.abs(sin);
  const bh = W * Math.abs(sin) + H * Math.abs(cos);
  const fx = c.flipX ? -1 : 1;
  const fy = c.flipY ? -1 : 1;
  const ox = c.rect.x * bw - bw / 2;
  const oy = c.rect.y * bh - bh / 2;
  const a = fx * cos;
  const b = fy * -sin;
  const cc = fx * sin;
  const d = fy * cos;
  const e = fx * (cos * ox + sin * oy) + W / 2;
  const f = fy * (-sin * ox + cos * oy) + H / 2;
  const outW = c.rect.width * bw;
  const outH = c.rect.height * bh;
  const map = (x: number, y: number): [number, number] => [a * x + cc * y + e, b * x + d * y + f];
  return [map(0, 0), map(outW, 0), map(outW, outH), map(0, outH)];
}

/** The ellipse inscribed in a (possibly rotated) rectangle given by its corners, as an SVG path. */
function ellipsePath(p: [number, number][]): string {
  const [a, b, c, d] = p as [
    [number, number],
    [number, number],
    [number, number],
    [number, number],
  ];
  const cx = (a[0] + c[0]) / 2;
  const cy = (a[1] + c[1]) / 2;
  const rx = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2;
  const ry = Math.hypot(d[0] - a[0], d[1] - a[1]) / 2;
  const rad = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const angle = (rad * 180) / Math.PI;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const sx = cx - rx * ux;
  const sy = cy - rx * uy;
  const ex = cx + rx * ux;
  const ey = cy + rx * uy;
  return `M${sx} ${sy}A${rx} ${ry} ${angle} 1 0 ${ex} ${ey}A${rx} ${ry} ${angle} 1 0 ${sx} ${sy}`;
}

export function isIdentityCrop(c: CropLike): boolean {
  const r = c.rect;
  return (
    c.rotation === 0 &&
    !c.flipX &&
    !c.flipY &&
    (c.mask ?? 'none') === 'none' &&
    r.x === 0 &&
    r.y === 0 &&
    r.width === 1 &&
    r.height === 1
  );
}

/**
 * Tools that work in image space (redact, annotate) render the image before
 * crop and resize, because that is the space their shapes live in. This clips
 * the preview to what the crop keeps, so the user still sees the picture they
 * are working on rather than one with a border they already cut off.
 *
 * A `path()` clip in image pixels rather than a percentage polygon: the canvas
 * is sized in image pixels, so the numbers line up, and it is the only form
 * that can express a rotated crop or a circular one. It does not interpolate
 * with `polygon()`, which is fine here — this one is set on entry, not
 * revealed.
 */
export function cropClipPath(c: CropLike | undefined, W: number, H: number): string | null {
  if (!c || isIdentityCrop(c) || !W || !H) return null;
  const poly = cropPolygon(c, W, H);
  const inner =
    c.mask === 'circle'
      ? ellipsePath(poly)
      : `${poly.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x} ${y}`).join(' ')} Z`;
  return `path('${inner}')`;
}

/** The box around what the crop keeps, in image pixels; null for no crop. */
export function cropBox(c: CropLike | undefined, W: number, H: number): Rect | null {
  if (!c || isIdentityCrop(c) || !W || !H) return null;
  const poly = cropPolygon(c, W, H);
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}
