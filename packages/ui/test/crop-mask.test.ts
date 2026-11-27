import { describe, expect, it } from 'vitest';
import { cropPolygon, isIdentityCrop } from '../src/tools/crop-mask.js';

const full = { x: 0, y: 0, width: 1, height: 1 };
const close = (p: [number, number][], q: [number, number][]) => {
  for (let i = 0; i < 4; i++) {
    expect(p[i]?.[0]).toBeCloseTo(q[i]?.[0] as number, 6);
    expect(p[i]?.[1]).toBeCloseTo(q[i]?.[1] as number, 6);
  }
};

describe('cropPolygon', () => {
  it('identity crop covers the image', () => {
    expect(isIdentityCrop({ rotation: 0, flipX: false, flipY: false, rect: full })).toBe(true);
    close(cropPolygon({ rotation: 0, flipX: false, flipY: false, rect: full }, 400, 200), [
      [0, 0],
      [400, 0],
      [400, 200],
      [0, 200],
    ]);
  });
  it('an axis-aligned rect maps to the same fraction of the image', () => {
    const rect = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
    close(cropPolygon({ rotation: 0, flipX: false, flipY: false, rect }, 400, 200), [
      [100, 50],
      [300, 50],
      [300, 150],
      [100, 150],
    ]);
  });
  it('a quarter turn with the full rect still covers the image', () => {
    const poly = cropPolygon(
      { rotation: Math.PI / 2, flipX: false, flipY: false, rect: full },
      400,
      200,
    );
    const xs = poly.map((p) => Math.round(p[0]));
    const ys = poly.map((p) => Math.round(p[1]));
    expect(Math.min(...xs)).toBeCloseTo(0);
    expect(Math.max(...xs)).toBeCloseTo(400);
    expect(Math.min(...ys)).toBeCloseTo(0);
    expect(Math.max(...ys)).toBeCloseTo(200);
  });
  it('a horizontal flip mirrors the polygon', () => {
    const rect = { x: 0, y: 0, width: 0.5, height: 1 };
    const poly = cropPolygon({ rotation: 0, flipX: true, flipY: false, rect }, 400, 200);
    const xs = poly.map((p) => Math.round(p[0]));
    expect(Math.min(...xs)).toBeCloseTo(200);
    expect(Math.max(...xs)).toBeCloseTo(400);
  });
});
