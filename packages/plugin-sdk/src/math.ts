/**
 * Deterministic helpers for JavaScript kernels. Everything here is integer
 * math or IEEE-754 operations that every engine performs identically (add,
 * subtract, multiply, divide, floor). Avoid `Math.sin`, `Math.pow`,
 * `Math.exp` and friends in kernels: engines are free to differ in their last
 * bits. Precompute such tables in Rust or ship them as constants.
 */

/** Round half away from zero, the rule the Rust core uses. */
export function roundHalfAwayFromZero(x: number): number {
  return x < 0 ? -Math.floor(-x + 0.5) : Math.floor(x + 0.5);
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

/** 0..1 to 0..255 with the core's rounding. */
export function toByte(x: number): number {
  return roundHalfAwayFromZero(clamp(x, 0, 1) * 255);
}

/** Builds a 256-entry lookup table from a function on 0..1. */
export function buildLut(fn: (x: number) => number): Uint8Array {
  const lut = new Uint8Array(256);
  for (let i = 0; i < 256; i++) lut[i] = toByte(fn(i / 255));
  return lut;
}

/** Applies a lookup table to the RGB channels in place, leaving alpha untouched. */
export function applyLut(data: Uint8Array | Uint8ClampedArray, lut: Uint8Array): void {
  for (let i = 0; i < data.length; i += 4) {
    data[i] = lut[data[i] as number] as number;
    data[i + 1] = lut[data[i + 1] as number] as number;
    data[i + 2] = lut[data[i + 2] as number] as number;
  }
}

/**
 * Integer box blur, one horizontal-then-vertical pass with clamped edges on a
 * single-channel `Uint16Array` plane. Matches the Rust core's `box_blur_pass`.
 */
export function boxBlurPass(
  src: Uint16Array,
  dst: Uint16Array,
  width: number,
  height: number,
  radius: number,
): void {
  const tmp = new Uint16Array(width * height);
  const window = 2 * radius + 1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let i = 0; i <= radius; i++) sum += src[row + Math.min(i, width - 1)] as number;
    sum += (src[row] as number) * radius;
    for (let x = 0; x < width; x++) {
      tmp[row + x] = Math.floor((sum + Math.floor(window / 2)) / window);
      const add = src[row + Math.min(x + radius + 1, width - 1)] as number;
      const sub = src[row + Math.max(x - radius, 0)] as number;
      sum = sum + add - sub;
    }
  }
  for (let x = 0; x < width; x++) {
    const at = (y: number) => tmp[Math.min(y, height - 1) * width + x] as number;
    let sum = 0;
    for (let i = 0; i <= radius; i++) sum += at(i);
    sum += at(0) * radius;
    for (let y = 0; y < height; y++) {
      dst[y * width + x] = Math.floor((sum + Math.floor(window / 2)) / window);
      const add = at(y + radius + 1);
      const sub = at(Math.max(y - radius, 0));
      sum = sum + add - sub;
    }
  }
}

/** Three box passes, matching the Rust core's `box_blur3`. */
export function boxBlur3(plane: Uint16Array, width: number, height: number, radius: number): void {
  if (radius === 0) return;
  const buf = new Uint16Array(width * height);
  boxBlurPass(plane, buf, width, height, radius);
  boxBlurPass(buf, plane, width, height, radius);
  boxBlurPass(plane, buf, width, height, radius);
  plane.set(buf);
}
