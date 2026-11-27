/**
 * Letterbox geometry for a square model input, and the way back.
 *
 * The working copy is scaled uniformly so its longer side fits `size`, centred on a
 * grey canvas. Boxes come back in input pixels and are mapped to the working copy's
 * normalised `image` space, which is also the redact operation's space.
 */

import type { Rect, RgbaBuffer } from '@sealpixel/core';

export interface Letterbox {
  /** Model input side length in pixels. */
  size: number;
  /** Uniform scale from source pixels to input pixels. */
  scale: number;
  /** Scaled image size inside the input. */
  scaledWidth: number;
  scaledHeight: number;
  /** Offset of the scaled image inside the input. */
  padX: number;
  padY: number;
}

/** Grey used by YOLO letterboxing, in 0..255. */
export const PAD_GREY = 114;

export function letterboxGeometry(width: number, height: number, size: number): Letterbox {
  const scale = Math.min(size / width, size / height);
  const scaledWidth = Math.round(width * scale);
  const scaledHeight = Math.round(height * scale);
  return {
    size,
    scale,
    scaledWidth,
    scaledHeight,
    padX: Math.floor((size - scaledWidth) / 2),
    padY: Math.floor((size - scaledHeight) / 2),
  };
}

/**
 * Weights of an area-averaging resize along one axis: for every destination
 * index, the source indices it covers and how much of each. Plain arithmetic
 * over IEEE doubles, evaluated in a fixed order, so every engine computes the
 * same bytes — which a canvas `drawImage` does not promise.
 */
function areaWeights(src: number, dst: number): { start: number; weights: number[] }[] {
  const scale = src / dst;
  const out: { start: number; weights: number[] }[] = [];
  for (let i = 0; i < dst; i++) {
    const from = i * scale;
    const to = (i + 1) * scale;
    const start = Math.floor(from);
    const stop = Math.min(src, Math.ceil(to));
    const weights: number[] = [];
    for (let j = start; j < stop; j++) {
      weights.push((Math.min(to, j + 1) - Math.max(from, j)) / scale);
    }
    out.push({ start, weights });
  }
  return out;
}

/**
 * Shrinks (or grows) RGBA pixels to `dstWidth` × `dstHeight` by averaging the
 * source area under each destination pixel, separably: rows first, then
 * columns. Alpha is carried along like a colour. Deterministic across engines.
 */
export function resizeArea(
  image: RgbaBuffer,
  dstWidth: number,
  dstHeight: number,
): Uint8ClampedArray {
  const { width: sw, height: sh, data } = image;
  const xs = areaWeights(sw, dstWidth);
  const ys = areaWeights(sh, dstHeight);
  // Pass 1: every source row to the destination width.
  const rows = new Float64Array(sh * dstWidth * 4);
  for (let y = 0; y < sh; y++) {
    const srcRow = y * sw * 4;
    const dstRow = y * dstWidth * 4;
    for (let x = 0; x < dstWidth; x++) {
      const { start, weights } = xs[x] as { start: number; weights: number[] };
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let k = 0; k < weights.length; k++) {
        const w = weights[k] as number;
        const o = srcRow + (start + k) * 4;
        r += (data[o] as number) * w;
        g += (data[o + 1] as number) * w;
        b += (data[o + 2] as number) * w;
        a += (data[o + 3] as number) * w;
      }
      const d = dstRow + x * 4;
      rows[d] = r;
      rows[d + 1] = g;
      rows[d + 2] = b;
      rows[d + 3] = a;
    }
  }
  // Pass 2: the resized rows to the destination height.
  const out = new Uint8ClampedArray(dstWidth * dstHeight * 4);
  for (let y = 0; y < dstHeight; y++) {
    const { start, weights } = ys[y] as { start: number; weights: number[] };
    const dstRow = y * dstWidth * 4;
    for (let x = 0; x < dstWidth; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let k = 0; k < weights.length; k++) {
        const w = weights[k] as number;
        const o = (start + k) * dstWidth * 4 + x * 4;
        r += (rows[o] as number) * w;
        g += (rows[o + 1] as number) * w;
        b += (rows[o + 2] as number) * w;
        a += (rows[o + 3] as number) * w;
      }
      const d = dstRow + x * 4;
      out[d] = Math.round(r);
      out[d + 1] = Math.round(g);
      out[d + 2] = Math.round(b);
      out[d + 3] = Math.round(a);
    }
  }
  return out;
}

/**
 * The model input as RGBA: the image shrunk with `resizeArea` and centred on a
 * grey square of `geometry.size`. No canvas anywhere, so the bytes are the same
 * in every engine.
 */
export function letterboxPixels(image: RgbaBuffer, geometry: Letterbox): Uint8ClampedArray {
  const { size, scaledWidth, scaledHeight, padX, padY } = geometry;
  const out = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = PAD_GREY;
    out[i + 1] = PAD_GREY;
    out[i + 2] = PAD_GREY;
    out[i + 3] = 255;
  }
  const scaled = resizeArea(image, scaledWidth, scaledHeight);
  for (let y = 0; y < scaledHeight; y++) {
    out.set(
      scaled.subarray(y * scaledWidth * 4, (y + 1) * scaledWidth * 4),
      ((padY + y) * size + padX) * 4,
    );
  }
  return out;
}

/**
 * Converts letterboxed RGBA pixels (`size` × `size`, straight alpha ignored)
 * into a planar float32 NCHW tensor in 0..1, RGB order.
 */
export function rgbaToNchw(rgba: Uint8ClampedArray | Uint8Array, size: number): Float32Array {
  const plane = size * size;
  const out = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    const o = i * 4;
    out[i] = (rgba[o] as number) / 255;
    out[plane + i] = (rgba[o + 1] as number) / 255;
    out[2 * plane + i] = (rgba[o + 2] as number) / 255;
  }
  return out;
}

/**
 * Maps an `x1, y1, x2, y2` box in input pixels back to a normalised rect over
 * the source. Returns `null` when the box collapses below the smallest region
 * the redact schema accepts.
 */
export function unletterbox(
  box: readonly [number, number, number, number],
  geometry: Letterbox,
  width: number,
  height: number,
): Rect | null {
  const [x1, y1, x2, y2] = box;
  const left = clamp01((x1 - geometry.padX) / geometry.scale / width);
  const top = clamp01((y1 - geometry.padY) / geometry.scale / height);
  const right = clamp01((x2 - geometry.padX) / geometry.scale / width);
  const bottom = clamp01((y2 - geometry.padY) / geometry.scale / height);
  const rect = { x: left, y: top, width: right - left, height: bottom - top };
  if (rect.width <= MIN_SIDE || rect.height <= MIN_SIDE) return null;
  return rect;
}

/** Smallest normalised side a region keeps or a proposal needs; `RectSchema` needs `> 0`. */
export const MIN_SIDE = 0.002;

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Intersection over union of two normalised rects. */
export function iou(a: Rect, b: Rect): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.width * a.height + b.width * b.height - inter;
  return union > 0 ? inter / union : 0;
}
