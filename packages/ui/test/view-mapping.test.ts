import type { Geometry } from '@sealpixel/core';
import { describe, expect, it } from 'vitest';
import {
  apply,
  compose,
  invert,
  previewToSource,
  scaleOf,
  screenVector,
  viewTurn,
} from '../src/view-mapping.js';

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

describe('viewTurn', () => {
  const stage = (transform?: [number, number, number, number, number, number]) => ({
    name: 'crop',
    logicalIn: size(400, 200),
    logicalOut: size(400, 200),
    actualIn: size(400, 200),
    actualOut: size(400, 200),
    ...(transform ? { transform } : {}),
  });
  const geometry = (transform?: [number, number, number, number, number, number]): Geometry => ({
    stages: transform ? [stage(transform)] : [],
    logicalOut: size(400, 200),
    actualOut: size(400, 200),
    scale: 1,
  });
  /** The geometry of a preview with no crop: what a tool in image space shows. */
  const before = geometry();

  it('is null when the stage shows the output, or a view with the same orientation', () => {
    const output = geometry([1, 0, 0, 1, 20, 10]);
    expect(viewTurn(output, output, 400, 200)).toBeNull();
    expect(viewTurn(output, before, 400, 200)).toBeNull();
  });

  it('turns the view by the angle of the crop, in a box that holds it', () => {
    // Output to source turns by -90 degrees, so source to output turns by 90.
    const turn = viewTurn(geometry([0, -1, 1, 0, 0, 200]), before, 400, 200);
    expect(turn).not.toBeNull();
    if (!turn) return;
    expect(turn.width).toBe(200);
    expect(turn.height).toBe(400);
    expect(turn.mirrored).toBe(false);
    // The four corners of the preview are the four corners of the box.
    const corners = [
      apply(turn.toBox, 0, 0),
      apply(turn.toBox, 400, 0),
      apply(turn.toBox, 400, 200),
      apply(turn.toBox, 0, 200),
    ];
    expect(corners).toEqual([
      { x: 200, y: 0 },
      { x: 200, y: 400 },
      { x: 0, y: 400 },
      { x: 0, y: 0 },
    ]);
    // Right on the screen is up in the preview.
    const [x, y] = screenVector(turn, 1, 0);
    expect(x).toBeCloseTo(0);
    expect(y).toBeCloseTo(-1);
    expect(turn.axis).toBeCloseTo(-Math.PI / 2);
  });

  it('has the flip of the crop', () => {
    const turn = viewTurn(geometry([-1, 0, 0, 1, 400, 0]), before, 400, 200);
    expect(turn?.mirrored).toBe(true);
    expect(turn?.width).toBe(400);
    if (!turn) return;
    expect(apply(turn.toBox, 0, 0)).toEqual({ x: 400, y: 0 });
    // Right on the screen is left in the preview. Down stays down.
    expect(screenVector(turn, 1, 0)[0]).toBeCloseTo(-1);
    expect(screenVector(turn, 0, 1)[1]).toBeCloseTo(1);
  });

  it('keeps the length of a vector at any angle', () => {
    const a = 0.3;
    const turn = viewTurn(
      geometry([Math.cos(a), -Math.sin(a), Math.sin(a), Math.cos(a), 0, 0]),
      before,
      400,
      200,
    );
    expect(turn?.axis).toBeCloseTo(-a);
    const [x, y] = screenVector(turn ?? null, 3, 4);
    expect(Math.hypot(x, y)).toBeCloseTo(5);
    expect(screenVector(null, 3, 4)).toEqual([3, 4]);
  });
});
