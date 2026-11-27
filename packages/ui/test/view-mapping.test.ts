import type { Geometry } from '@sealpixel/core';
import { describe, expect, it } from 'vitest';
import { apply, compose, invert, previewToSource, scaleOf } from '../src/view-mapping.js';

const size = (width: number, height: number) => ({ width, height });

describe('previewToSource', () => {
  it('is the working copy scale alone when no stage changes the size', () => {
    const g: Geometry = {
      stages: [
        {
          name: 'color',
          logicalIn: size(1600, 1067),
          logicalOut: size(1600, 1067),
          actualIn: size(800, 533),
          actualOut: size(800, 533),
        },
      ],
      logicalOut: size(1600, 1067),
      actualOut: size(800, 533),
      scale: 0.5,
    };
    const m = previewToSource(g);
    expect(apply(m, 400, 200)).toEqual({ x: 800, y: 400 });
    expect(scaleOf(m)).toBeCloseTo(2);
  });

  it('undoes a crop offset and a resize scale', () => {
    // Crop keeps the right half (actual 400×533 of 800×533), resize halves it.
    const g: Geometry = {
      stages: [
        {
          name: 'crop',
          logicalIn: size(1600, 1067),
          logicalOut: size(800, 1067),
          actualIn: size(800, 533),
          actualOut: size(400, 533),
          transform: [1, 0, 0, 1, 400, 0],
        },
        {
          name: 'resize',
          logicalIn: size(800, 1067),
          logicalOut: size(400, 533),
          actualIn: size(400, 533),
          actualOut: size(200, 266),
        },
      ],
      logicalOut: size(400, 533),
      actualOut: size(200, 266),
      scale: 0.5,
    };
    const m = previewToSource(g);
    // Preview origin is the crop origin: actual (400, 0) → logical (800, 0).
    expect(apply(m, 0, 0)).toEqual({ x: 800, y: 0 });
    // Preview (100, 133) → actual crop out (200, 266) → actual source (600, 266) → logical (1200, 532).
    const p = apply(m, 100, 133);
    expect(p.x).toBeCloseTo(1200);
    expect(p.y).toBeCloseTo(533, 0);
    // Source px per preview px: about 2 (resize, 533/266 is not exact) × 2 (working copy).
    expect(scaleOf(m)).toBeCloseTo(4, 1);
    const back = apply(invert(m), p.x, p.y);
    expect(back.x).toBeCloseTo(100);
    expect(back.y).toBeCloseTo(133);
  });

  it('composes in application order', () => {
    const t = compose([1, 0, 0, 1, 10, 0], [2, 0, 0, 2, 0, 0]); // scale, then translate
    expect(apply(t, 1, 1)).toEqual({ x: 12, y: 2 });
  });
});
