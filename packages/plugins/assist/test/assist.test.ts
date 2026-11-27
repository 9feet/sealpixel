import type { Rect } from '@sealpixel/core';
import { compile, createEditLog, createRegistry, toPipeline } from '@sealpixel/core';
import { REDACT_DEFAULT_OPTIONS, redactAdd, redactPlugin } from '@sealpixel/plugin-redact';
import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  ASSIST_DEFAULT_OPTIONS,
  AssistOptionsSchema,
  assistPlugin,
  filterDetections,
  padPolygon,
  padRect,
  polygonBounds,
  toRedactAdd,
  usablePolygon,
} from '../src/index.js';

const source = { id: 's', width: 100, height: 50 };
const ctx = { logical: source, actual: source, scale: 1, mode: 'truth' as const };

describe('assist plugin', () => {
  it('declares no operations and plans no stage', () => {
    expect(assistPlugin.operations).toHaveLength(0);
    const registry = createRegistry([assistPlugin, redactPlugin]);
    const doc = compile(createEditLog(source, registry), registry);
    expect(toPipeline(doc, registry, ctx).map((s) => s.name)).not.toContain('assist');
  });

  it('is accepted in a log that lists it without any of its ops', () => {
    const registry = createRegistry([assistPlugin, redactPlugin]);
    const log = createEditLog(source, registry);
    expect(log.plugins).toMatchObject({ assist: 1, redact: redactPlugin.version });
    expect(() => registry.parseEditLog(JSON.parse(JSON.stringify(log)))).not.toThrow();
  });

  it('validates its options', () => {
    expect(AssistOptionsSchema.parse(ASSIST_DEFAULT_OPTIONS)).toEqual(ASSIST_DEFAULT_OPTIONS);
    expect(() => AssistOptionsSchema.parse({ ...ASSIST_DEFAULT_OPTIONS, minScore: 1.5 })).toThrow();
    expect(() => AssistOptionsSchema.parse({ ...ASSIST_DEFAULT_OPTIONS, padding: 0.9 })).toThrow();
    expect(() =>
      AssistOptionsSchema.parse({ ...ASSIST_DEFAULT_OPTIONS, wasmPaths: '/ort' }),
    ).toThrow();
    expect(() =>
      AssistOptionsSchema.parse({
        ...ASSIST_DEFAULT_OPTIONS,
        model: { url: '/m.onnx', sha256: 'not-a-hash' },
      }),
    ).toThrow();
    expect(() => AssistOptionsSchema.parse({ ...ASSIST_DEFAULT_OPTIONS, run: 'always' })).toThrow();
    expect(() =>
      AssistOptionsSchema.parse({ ...ASSIST_DEFAULT_OPTIONS, acceptAbove: 1.2 }),
    ).toThrow();
    expect(() =>
      AssistOptionsSchema.parse({ ...ASSIST_DEFAULT_OPTIONS, mode: 'smudge' }),
    ).toThrow();
    expect(() => AssistOptionsSchema.parse({ ...ASSIST_DEFAULT_OPTIONS, amount: 0 })).toThrow();
    // A pixelate cell of one pixel shows the pixel: the redact options start at 2 too.
    expect(() => AssistOptionsSchema.parse({ ...ASSIST_DEFAULT_OPTIONS, amount: 1 })).toThrow();
    expect(AssistOptionsSchema.parse({ ...ASSIST_DEFAULT_OPTIONS, amount: 2 }).amount).toBe(2);
    expect(() =>
      AssistOptionsSchema.parse({ ...ASSIST_DEFAULT_OPTIONS, maxSuggestions: 0 }),
    ).toThrow();
    const configured = assistPlugin.configure({ run: 'load', minScore: 0.8, classes: ['plate'] });
    expect(configured.options).toMatchObject({
      run: 'load',
      minScore: 0.8,
      classes: ['plate'],
      padding: 0.02,
      model: null,
    });
    const sized = assistPlugin.configure({
      model: { url: '/m.onnx', sha256: 'a'.repeat(64), inputSize: 512 },
    });
    expect(sized.options.model?.inputSize).toBe(512);
  });
});

describe('helpers', () => {
  it('pads and clamps a rect', () => {
    expect(padRect({ x: 0.5, y: 0.5, width: 0.1, height: 0.1 }, 0.05)).toEqual({
      x: 0.45,
      y: 0.45,
      width: expect.closeTo(0.2, 10),
      height: expect.closeTo(0.2, 10),
    });
    const edge = padRect({ x: 0, y: 0.98, width: 0.1, height: 0.02 }, 0.05);
    expect(edge.x).toBe(0);
    expect(edge.y + edge.height).toBeLessThanOrEqual(1);
  });

  it('filters by score, class and cap, best first', () => {
    const list = [
      { rect: { x: 0, y: 0, width: 0.1, height: 0.1 }, score: 0.4, label: 'plate' },
      { rect: { x: 0, y: 0, width: 0.1, height: 0.1 }, score: 0.9, label: 'face' },
      { rect: { x: 0, y: 0, width: 0.1, height: 0.1 }, score: 0.6, label: 'plate' },
      { rect: { x: 0, y: 0, width: 0.1, height: 0.1 }, score: 0.7, label: 'plate' },
    ];
    const base = { minScore: 0.5, classes: [], maxSuggestions: 50 };
    expect(filterDetections(list, base).map((d) => d.score)).toEqual([0.9, 0.7, 0.6]);
    expect(filterDetections(list, { ...base, classes: ['plate'] }).map((d) => d.score)).toEqual([
      0.7, 0.6,
    ]);
    expect(filterDetections(list, { ...base, maxSuggestions: 1 }).map((d) => d.label)).toEqual([
      'face',
    ]);
  });
});

describe('the accepted operation', () => {
  const rect = { x: 0.1, y: 0.2, width: 0.3, height: 0.1 };
  const op = toRedactAdd(rect, { defaultMode: 'pixelate', defaultAmount: 12 }, 'op-1');

  it('carries exactly the fields of a hand-drawn rectangle', () => {
    expect(Object.keys(op).sort()).toEqual(['amount', 'id', 'mode', 'region', 'type']);
    expect(op).toEqual({
      type: 'redact.add',
      id: 'op-1',
      region: { kind: 'rect', rect },
      mode: 'pixelate',
      amount: 12,
    });
  });

  it('takes the redact default mode, mosaic, when the assist mode is null', () => {
    expect(toRedactAdd(rect, REDACT_DEFAULT_OPTIONS, 'op-3')).toMatchObject({
      mode: 'mosaic',
      amount: 12,
    });
  });

  it('takes mode and amount from the assist options when set', () => {
    const own = toRedactAdd(rect, { defaultMode: 'pixelate', defaultAmount: 12 }, 'op-2', {
      mode: 'blur',
      amount: 40,
    });
    expect(own).toMatchObject({ mode: 'blur', amount: 40 });
    expect(Object.keys(own).sort()).toEqual(['amount', 'id', 'mode', 'region', 'type']);
  });

  it('passes the strict redact schema unchanged', () => {
    expect(redactAdd.schema.parse(op)).toEqual(op);
    // The invariant: no field for a model, a score or a label.
    expect(() => redactAdd.schema.parse({ ...op, score: 0.9 })).toThrow();
    expect(() => redactAdd.schema.parse({ ...op, label: 'plate' })).toThrow();
  });
});

describe('polygon helpers', () => {
  it('accepts 3 or more points in 0..1 and nothing else', () => {
    const tri: [number, number][] = [
      [0, 0],
      [1, 0],
      [0.5, 1],
    ];
    expect(usablePolygon({ polygon: tri })).toEqual(tri);
    expect(usablePolygon({})).toBeNull();
    expect(usablePolygon({ polygon: tri.slice(0, 2) })).toBeNull();
    expect(usablePolygon({ polygon: [...tri.slice(0, 2), [0.5, Number.NaN]] })).toBeNull();
    expect(usablePolygon({ polygon: [...tri.slice(0, 2), [0.5, -0.1]] })).toBeNull();
  });

  it('rejects a polygon without area', () => {
    expect(
      usablePolygon({
        polygon: [
          [0.2, 0.3],
          [0.4, 0.3],
          [0.3, 0.3],
        ],
      }),
    ).toBeNull();
    expect(
      usablePolygon({
        polygon: [
          [0.5, 0.5],
          [0.5, 0.5],
          [0.5, 0.5],
        ],
      }),
    ).toBeNull();
  });

  it('grows a tilted, thin or concave polygon so that it still covers all of it', () => {
    const shapes: [number, number][][] = [
      // A tilted plate.
      [
        [0.4, 0.5],
        [0.6, 0.58],
        [0.6, 0.6],
        [0.4, 0.52],
      ],
      // A long, thin, tilted slab.
      [
        [0.1, 0.4],
        [0.9, 0.48],
        [0.9, 0.5],
        [0.1, 0.42],
      ],
      // A U shape.
      [
        [0.2, 0.2],
        [0.3, 0.2],
        [0.3, 0.5],
        [0.5, 0.5],
        [0.5, 0.2],
        [0.6, 0.2],
        [0.6, 0.6],
        [0.2, 0.6],
      ],
    ];
    for (const shape of shapes) {
      const grown = padPolygon(shape, 0.02);
      expect(grown).not.toBeNull();
      const g = grown as [number, number][];
      // Every point of the shape, and every point 0.02 away from it in x or y, is inside.
      for (let i = 0; i <= 200; i++) {
        for (let j = 0; j <= 200; j++) {
          const p: [number, number] = [i / 200, j / 200];
          if (!inside(shape, p)) continue;
          for (const [dx, dy] of [
            [0, 0],
            [0.0199, 0],
            [-0.0199, 0],
            [0, 0.0199],
            [0, -0.0199],
          ] as const)
            expect(insideOrOn(g, [p[0] + dx, p[1] + dy])).toBe(true);
        }
      }
    }
  });

  it('clips the grown polygon to the image and keeps it unchanged with no padding', () => {
    const corner: [number, number][] = [
      [0, 0],
      [0.1, 0],
      [0.05, 0.1],
    ];
    const grown = padPolygon(corner, 0.05) as [number, number][];
    for (const [x, y] of grown) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
    }
    expect(Math.min(...grown.map((p) => p[0]))).toBe(0);
    expect(padPolygon(corner, 0)).toEqual(corner);
  });

  it('gives null when the grown region needs too many points', () => {
    const circle = Array.from({ length: 2000 }, (_, i): [number, number] => {
      const a = (i / 2000) * 2 * Math.PI;
      return [0.5 + 0.3 * Math.cos(a), 0.5 + 0.3 * Math.sin(a)];
    });
    expect(padPolygon(circle, 0.01)).toBeNull();
  });

  it('gives the box around a polygon', () => {
    expect(
      polygonBounds([
        [0.2, 0.3],
        [0.5, 0.1],
        [0.4, 0.6],
      ]),
    ).toEqual({ x: 0.2, y: 0.1, width: expect.closeTo(0.3, 12), height: expect.closeTo(0.5, 12) });
  });

  it('keeps the rect region type for a rect argument', () => {
    const op = toRedactAdd(
      { x: 0, y: 0, width: 0.1, height: 0.1 },
      { defaultMode: 'blur', defaultAmount: 8 },
      'r',
    );
    expectTypeOf(op.region).toEqualTypeOf<{ kind: 'rect'; rect: Rect }>();
    expect(op.region.rect.width).toBe(0.1);
  });

  it('turns a path area into a path region and nothing more', () => {
    const points: [number, number][] = [
      [0.1, 0.1],
      [0.3, 0.1],
      [0.2, 0.3],
    ];
    const op = toRedactAdd(
      { kind: 'path', points },
      { defaultMode: 'blur', defaultAmount: 8 },
      'p',
    );
    expect(op).toEqual({
      type: 'redact.add',
      id: 'p',
      region: { kind: 'path', points },
      mode: 'blur',
      amount: 8,
    });
  });
});

/** Even-odd test, strict inside. */
function inside(poly: [number, number][], [x, y]: [number, number]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i] as [number, number];
    const [xj, yj] = poly[j] as [number, number];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Inside a convex polygon or on its edge, with a small tolerance, after clamping to the image. */
function insideOrOn(poly: [number, number][], p: [number, number]): boolean {
  const x = Math.min(1, Math.max(0, p[0]));
  const y = Math.min(1, Math.max(0, p[1]));
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i] as [number, number];
    const [bx, by] = poly[(i + 1) % poly.length] as [number, number];
    const c = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (Math.abs(c) < 1e-12) continue;
    const s = Math.sign(c);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}
