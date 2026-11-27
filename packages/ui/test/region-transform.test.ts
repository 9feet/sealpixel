import { createRegistry } from '@sealpixel/core';
import { redactPlugin } from '@sealpixel/plugins';
import { expect, it, describe as suite } from 'vitest';
import { shapeInFrame } from '../src/tools/annotate.js';
import {
  corners,
  describe,
  isAxisAligned,
  mapPoints,
  rectangleFrame,
  resize,
  slide,
  snapAngle,
  transformRegion,
} from '../src/tools/region-transform.js';

const W = 1200;
const H = 800;
const deg = (d: number) => (d * Math.PI) / 180;
const rect = { kind: 'rect' as const, rect: { x: 0.25, y: 0.25, width: 0.5, height: 0.25 } };

suite('describe', () => {
  it('reads a rectangle as an unrotated frame in preview pixels', () => {
    expect(describe(rect, W, H)).toEqual({
      cx: 600,
      cy: 300,
      width: 600,
      height: 200,
      rotation: 0,
    });
  });

  it('reads the rotation of a turned rect or ellipse', () => {
    const f = describe({ ...rect, rotation: deg(30) }, W, H);
    expect(f.rotation).toBeCloseTo(deg(30), 12);
    expect(describe({ kind: 'ellipse', rect: rect.rect, rotation: -1 }, W, H)).toEqual({
      cx: 600,
      cy: 300,
      width: 600,
      height: 200,
      rotation: -1,
    });
  });

  it('recognises a turned rectangle that an older log wrote as four points', () => {
    const from = describe(rect, W, H);
    const region = {
      kind: 'path' as const,
      points: corners({ ...from, rotation: deg(30) }).map((p): [number, number] => [
        p[0] / W,
        p[1] / H,
      ]),
    };
    const back = describe(region, W, H);
    expect(back.cx).toBeCloseTo(600, 6);
    expect(back.cy).toBeCloseTo(300, 6);
    expect(back.width).toBeCloseTo(600, 6);
    expect(back.height).toBeCloseTo(200, 6);
    expect(back.rotation).toBeCloseTo(deg(30), 9);
  });

  it('takes the bounding box of a freeform path', () => {
    const tri = {
      kind: 'path' as const,
      points: [
        [0.1, 0.1],
        [0.5, 0.1],
        [0.3, 0.6],
      ] as [number, number][],
    };
    expect(rectangleFrame(tri.points.map((p) => [p[0] * W, p[1] * H]))).toBeNull();
    expect(describe(tri, W, H)).toEqual({ cx: 360, cy: 280, width: 480, height: 400, rotation: 0 });
  });
});

suite('resize', () => {
  const frame = describe(rect, W, H);

  it('moves one edge and keeps the opposite one', () => {
    const f = resize(frame, 'e', 100, 0);
    expect(f.width).toBe(700);
    expect(f.cx).toBe(650);
    expect(corners(f)[0]).toEqual([300, 200]);
  });

  it('works along the turned axes of a turned box', () => {
    const turned = { ...frame, rotation: deg(90) };
    // Screen-down is the box's own +x when it is turned by a quarter.
    const f = resize(turned, 'e', 0, 100);
    expect(f.width).toBeCloseTo(700, 9);
    expect(f.height).toBeCloseTo(200, 9);
    expect(f.cy).toBeCloseTo(350, 9);
  });

  it('never shrinks a side below the minimum', () => {
    const f = resize(frame, 'w', 1000, 0, 6);
    expect(f.width).toBe(6);
    expect(corners(f)[1]?.[0]).toBeCloseTo(900, 9);
  });
});

suite('snapAngle and isAxisAligned', () => {
  it('snaps within two degrees of a quarter turn and leaves the rest alone', () => {
    expect(snapAngle(deg(1))).toBe(0);
    expect(snapAngle(deg(89))).toBeCloseTo(deg(90), 12);
    expect(snapAngle(deg(30))).toBeCloseTo(deg(30), 12);
    expect(isAxisAligned(deg(180))).toBe(true);
    expect(isAxisAligned(deg(45))).toBe(false);
  });
});

suite('transformRegion', () => {
  const from = describe(rect, W, H);

  it('keeps a resized rectangle a rect', () => {
    const region = transformRegion(rect, from, resize(from, 'se', 60, 40), W, H) as {
      kind: string;
      rect: { x: number; y: number; width: number; height: number };
    };
    expect(region.kind).toBe('rect');
    expect(region.rect.x).toBeCloseTo(0.25, 9);
    expect(region.rect.y).toBeCloseTo(0.25, 9);
    expect(region.rect.width).toBeCloseTo(0.55, 9);
    expect(region.rect.height).toBeCloseTo(0.3, 9);
  });

  it('writes a turned rectangle as a rect with its rotation and a quarter turn unturned', () => {
    const turned = transformRegion(rect, from, { ...from, rotation: deg(20) }, W, H);
    expect(turned).toEqual({ kind: 'rect', rect: rect.rect, rotation: deg(20) });
    const quarter = transformRegion(rect, from, { ...from, rotation: deg(90) }, W, H);
    expect(quarter?.kind).toBe('rect');
    // A 600 by 200 box turned by a quarter is 200 by 600, about the same centre.
    expect((quarter as { rect: { width: number; height: number } }).rect.width).toBeCloseTo(
      200 / W,
      9,
    );
    expect((quarter as { rect: { width: number; height: number } }).rect.height).toBeCloseTo(
      600 / H,
      9,
    );
    expect(quarter).not.toHaveProperty('rotation');
  });

  it('keeps an ellipse an ellipse when it is resized or turned', () => {
    const ellipse = { kind: 'ellipse' as const, rect: rect.rect };
    const f = describe(ellipse, W, H);
    expect(transformRegion(ellipse, f, resize(f, 'e', 60, 0), W, H)).toMatchObject({
      kind: 'ellipse',
      rect: { x: 0.25, width: 0.55 },
    });
    expect(transformRegion(ellipse, f, { ...f, rotation: deg(-40) }, W, H)).toEqual({
      kind: 'ellipse',
      rect: rect.rect,
      rotation: deg(-40),
    });
  });

  it('writes an older four-point rectangle as a turned rect', () => {
    const from = describe(rect, W, H);
    const legacy = {
      kind: 'path' as const,
      points: corners({ ...from, rotation: deg(30) }).map((p): [number, number] => [
        p[0] / W,
        p[1] / H,
      ]),
    };
    const f = describe(legacy, W, H);
    const region = transformRegion(legacy, f, resize(f, 'e', 0, 0), W, H) as {
      kind: string;
      rect: { x: number; width: number };
      rotation: number;
    };
    expect(region.kind).toBe('rect');
    expect(region.rect.x).toBeCloseTo(0.25, 9);
    expect(region.rect.width).toBeCloseTo(0.5, 9);
    expect(region.rotation).toBeCloseTo(deg(30), 9);
  });

  it('refuses a turn whose unturned rect leaves the unit range', () => {
    // A 700 by 100 px box on a 200 by 800 image, turned by 85 degrees: its corners
    // stay inside, but its unturned rect would start 250 px left of the image.
    const f = { cx: 100, cy: 400, width: 700, height: 100, rotation: deg(85) };
    expect(corners(f).every(([x, y]) => x >= 0 && x <= 200 && y >= 0 && y <= 800)).toBe(true);
    expect(transformRegion(rect, f, f, 200, 800)).toBeNull();
  });

  it('turning and turning back gives the original rectangle', () => {
    const turned = transformRegion(rect, from, { ...from, rotation: deg(33) }, W, H) as {
      kind: 'rect';
      rect: { x: number; y: number; width: number; height: number };
      rotation: number;
    };
    const f2 = describe(turned, W, H);
    const back = transformRegion(turned, f2, { ...f2, rotation: 0 }, W, H) as {
      kind: 'rect';
      rect: { x: number; y: number; width: number; height: number };
    };
    expect(back.kind).toBe('rect');
    expect(back.rect.x).toBeCloseTo(0.25, 9);
    expect(back.rect.width).toBeCloseTo(0.5, 9);
  });
});

suite('slide', () => {
  const turned: [number, number][] = [
    [0.742, 0.133],
    [0.9, 0.764],
    [0.807, 0.817],
    [0.649, 0.186],
  ];
  const sides = (pts: [number, number][]) =>
    pts.map((p, i) => {
      const q = pts[(i + 1) % pts.length] as [number, number];
      return Math.hypot(p[0] - q[0], p[1] - q[1]);
    });

  it('moves every point by the same amount', () => {
    const moved = slide(turned, 0.05, -0.1);
    expect(moved[0]?.[0]).toBeCloseTo(0.792, 9);
    expect(moved[0]?.[1]).toBeCloseTo(0.033, 9);
    expect(sides(moved)).toEqual(sides(turned));
  });

  it('stops at the edge and keeps the shape', () => {
    const moved = slide(turned, 0.5, 0.5);
    expect(Math.max(...moved.map((p) => p[0]))).toBeCloseTo(1, 9);
    expect(Math.max(...moved.map((p) => p[1]))).toBeCloseTo(1, 9);
    const before = sides(turned);
    for (const [i, v] of sides(moved).entries()) expect(v).toBeCloseTo(before[i] ?? 0, 9);
  });

  it('pins an axis whose points already straddle the square', () => {
    const wide: [number, number][] = [
      [-0.1, 0.2],
      [1.1, 0.2],
      [1.1, 0.4],
      [-0.1, 0.4],
    ];
    expect(slide(wide, 0.3, 0.3)).toEqual([
      [-0.1, 0.5],
      [1.1, 0.5],
      [1.1, 0.7],
      [-0.1, 0.7],
    ]);
  });
});

suite('mapPoints', () => {
  it('scales along the old axes and turns to the new ones', () => {
    const from = { cx: 100, cy: 100, width: 100, height: 50, rotation: 0 };
    const to = { cx: 300, cy: 200, width: 200, height: 50, rotation: deg(90) };
    // The right edge midpoint of the old frame lands on the bottom of the new one, twice as far out.
    const [p] = mapPoints([[150, 100]], from, to) as [[number, number]];
    expect(p[0]).toBeCloseTo(300, 9);
    expect(p[1]).toBeCloseTo(300, 9);
    // The centre stays the centre.
    const [c] = mapPoints([[100, 100]], from, to) as [[number, number]];
    expect(c[0]).toBeCloseTo(300, 9);
    expect(c[1]).toBeCloseTo(200, 9);
  });

  it('is the identity for the same frame', () => {
    const f = { cx: 10, cy: 20, width: 30, height: 40, rotation: deg(17) };
    const [p] = mapPoints([[3, 4]], f, f) as [[number, number]];
    expect(p[0]).toBeCloseTo(3, 9);
    expect(p[1]).toBeCloseTo(4, 9);
  });
});

suite('a turned rectangle under shapes ["rect"] with enforce', () => {
  // The preview is a working copy: its size is the source's scaled and rounded, so
  // its aspect ratio differs from the source's a little.
  const cases = [
    { source: { id: 's', width: 4000, height: 3000 }, W: 2048, H: 1536 },
    { source: { id: 's', width: 6000, height: 251 }, W: 2048, H: 86 },
    { source: { id: 's', width: 333, height: 777 }, W: 333, H: 777 },
  ];
  for (const { source, W: w, H: h } of cases) {
    // A box of 40 by 20 preview pixels in the middle, so every turn stays inside.
    const box = { width: 40 / w, height: 20 / h };
    it(`is accepted when the preview is ${w} by ${h} for a ${source.width} by ${source.height} source`, () => {
      const registry = createRegistry([
        redactPlugin.configure({ shapes: ['rect'], enforce: true }),
      ]);
      const origin = {
        kind: 'rect' as const,
        rect: { x: 0.5 - box.width / 2, y: 0.5 - box.height / 2, ...box },
      };
      const from = describe(origin, w, h);
      for (const angle of [3, 30, 45, 71.5, 120]) {
        const region = transformRegion(origin, from, { ...from, rotation: deg(angle) }, w, h);
        expect(region?.kind).toBe('rect');
        expect(() =>
          registry.parseEditLog({
            version: 1,
            source,
            plugins: { redact: redactPlugin.version },
            ops: [
              { type: 'redact.add', id: 'a', region: origin, mode: 'pixelate', amount: 12 },
              { type: 'redact.update', id: 'b', regionId: 'a', region },
            ],
          }),
        ).not.toThrow();
      }
    });
  }
});

suite('an annotate turn over many drags', () => {
  it('is written within -180 to 180 degrees, as the log accepts one full turn at most', () => {
    const shape = {
      kind: 'ellipse' as const,
      rect: { x: 0.4, y: 0.4, width: 0.2, height: 0.2 },
      rotation: 3,
    };
    const from = { cx: 600, cy: 400, width: 240, height: 160, rotation: 3 };
    const turned = shapeInFrame(shape, from, { ...from, rotation: 3 + 4 }, W, H) as {
      rotation: number;
    };
    expect(turned.rotation).toBeCloseTo(7 - 2 * Math.PI, 12);
  });
});
