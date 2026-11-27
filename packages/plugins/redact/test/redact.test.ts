import {
  compile,
  createEditLog,
  createHistory,
  createRegistry,
  dispatch,
  toPipeline,
} from '@sealpixel/core';
import { describe, expect, it } from 'vitest';
import {
  REDACT_DEFAULT_OPTIONS,
  RedactOptionsSchema,
  redactAdd,
  redactPlugin,
} from '../src/index.js';

const registry = createRegistry([redactPlugin]);
const source = { id: 's', width: 100, height: 50 };
const ctx = { logical: source, actual: source, scale: 1, mode: 'truth' as const };
const rect = { kind: 'rect' as const, rect: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 } };

describe('redact plugin', () => {
  it('validates regions', () => {
    expect(
      redactAdd.schema.parse({
        type: 'redact.add',
        id: '1',
        region: rect,
        mode: 'blur',
        amount: 10,
      }).mode,
    ).toBe('blur');
    expect(() =>
      redactAdd.schema.parse({
        type: 'redact.add',
        id: '1',
        region: {
          kind: 'path',
          points: [
            [0, 0],
            [1, 1],
          ],
        },
        mode: 'blur',
        amount: 10,
      }),
    ).toThrow();
    expect(() =>
      redactAdd.schema.parse({
        type: 'redact.add',
        id: '1',
        region: rect,
        mode: 'smudge',
        amount: 10,
      }),
    ).toThrow();
    expect(() =>
      redactAdd.schema.parse({
        type: 'redact.add',
        id: '1',
        region: rect,
        mode: 'blur',
        amount: 0,
      }),
    ).toThrow();
  });

  it('adds, updates, removes and clears regions', () => {
    let h = createHistory(createEditLog(source, registry));
    h = dispatch(h, { type: 'redact.add', id: 'a', region: rect, mode: 'pixelate', amount: 12 });
    h = dispatch(h, {
      type: 'redact.add',
      id: 'b',
      region: {
        kind: 'path',
        points: [
          [0, 0],
          [1, 0],
          [0.5, 1],
        ],
      },
      mode: 'blur',
      amount: 20,
    });
    h = dispatch(h, { type: 'redact.update', id: 'c', regionId: 'a', amount: 16 });
    let doc = compile(h.log, registry);
    expect(doc.redact.regions.map((r) => [r.id, r.amount])).toEqual([
      ['a', 16],
      ['b', 20],
    ]);
    expect(toPipeline(doc, registry, ctx)).toEqual([
      {
        kind: 'core',
        name: 'redact',
        order: 200,
        params: {
          regions: [
            { region: rect, mode: 'pixelate', amount: 16 },
            {
              region: {
                kind: 'path',
                points: [
                  [0, 0],
                  [1, 0],
                  [0.5, 1],
                ],
              },
              mode: 'blur',
              amount: 20,
            },
          ],
        },
      },
    ]);
    h = dispatch(h, { type: 'redact.remove', id: 'd', regionId: 'b' });
    doc = compile(h.log, registry);
    expect(doc.redact.regions).toHaveLength(1);
    h = dispatch(h, { type: 'redact.clear', id: 'e' });
    expect(toPipeline(compile(h.log, registry), registry, ctx)).toEqual([]);
  });

  it('writes version 4 and passes mosaic through to the plan', () => {
    let h = createHistory(createEditLog(source, registry));
    expect(h.log.plugins).toMatchObject({ redact: 4 });
    h = dispatch(h, { type: 'redact.add', id: 'a', region: rect, mode: 'pixelate', amount: 12 });
    h = dispatch(h, { type: 'redact.update', id: 'b', regionId: 'a', mode: 'mosaic' });
    const log = registry.parseEditLog(JSON.parse(JSON.stringify(h.log)));
    expect(toPipeline(compile(log, registry), registry, ctx)[0]?.params).toEqual({
      regions: [{ region: rect, mode: 'mosaic', amount: 12 }],
    });
  });

  it('reads a log written by version 1 unchanged, and records the current version', () => {
    const op = { type: 'redact.add', id: 'a', region: rect, mode: 'blur', amount: 8 };
    const log = registry.parseEditLog({
      version: 1,
      source,
      plugins: { redact: 1 },
      ops: [op],
    });
    expect(log.ops).toEqual([op]);
    expect(log.plugins).toEqual({ redact: redactPlugin.version });
  });
});

describe('redact options', () => {
  it('reject a default amount or an amount range below 2 source px', () => {
    // A pixelate cell of one pixel is that pixel: the region would stay as it was.
    expect(() => redactPlugin.configure({ defaultAmount: 1 })).toThrow();
    expect(() =>
      redactPlugin.configure({ defaultAmount: 1.5, amountRange: { min: 1, max: 128, step: 1 } }),
    ).toThrow();
    expect(() =>
      redactPlugin.configure({ defaultAmount: 2, amountRange: { min: 2, max: 128, step: 1 } }),
    ).not.toThrow();
  });
});

describe('redact enforce with shapes ["rect"]', () => {
  const rectOnly = createRegistry([redactPlugin.configure({ shapes: ['rect'], enforce: true })]);
  const parse = (region: unknown) =>
    rectOnly.parseEditLog({
      version: 1,
      source,
      plugins: { redact: 2 },
      ops: [
        { type: 'redact.add', id: 'a', region: rect, mode: 'pixelate', amount: 12 },
        { type: 'redact.update', id: 'b', regionId: 'a', region },
      ],
    });
  /** The corners of a rectangle turned about its centre, normalised to the 100 x 50 source. */
  const turned = (cx: number, cy: number, w: number, h: number, deg: number) => {
    const a = (deg * Math.PI) / 180;
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    return {
      kind: 'path',
      points: [
        [-w / 2, -h / 2],
        [w / 2, -h / 2],
        [w / 2, h / 2],
        [-w / 2, h / 2],
      ].map(([x = 0, y = 0]) => [
        (cx + x * cos - y * sin) / source.width,
        (cy + x * sin + y * cos) / source.height,
      ]),
    };
  };

  it('checks a region by its kind: a turned rect is a rect, a four-point path is a path', () => {
    expect(() => parse({ ...rect, rotation: 0.5 })).not.toThrow();
    expect(() => parse(turned(50, 25, 40, 20, 30))).toThrow(/not offered/);
    expect(() =>
      parse({ kind: 'ellipse', rect: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 } }),
    ).toThrow(/not offered/);
  });

  it('rejects every other path', () => {
    const triangle = {
      kind: 'path',
      points: [
        [0.2, 0.2],
        [0.6, 0.2],
        [0.4, 0.6],
      ],
    };
    expect(() => parse(triangle)).toThrow(/not offered/);
    // A square in unit space is no rectangle on a 100 x 50 source once turned.
    const unitSquare = {
      kind: 'path',
      points: [
        [0.5, 0.2],
        [0.8, 0.5],
        [0.5, 0.8],
        [0.2, 0.5],
      ],
    };
    expect(() => parse(unitSquare)).toThrow(/not offered/);
    // A parallelogram: equal opposite sides, no right angle.
    const skewed = {
      kind: 'path',
      points: [
        [0.2, 0.2],
        [0.6, 0.2],
        [0.7, 0.6],
        [0.3, 0.6],
      ],
    };
    expect(() => parse(skewed)).toThrow(/not offered/);
  });
});

describe('redact default options', () => {
  it('start a new region as mosaic and still offer pixelate', () => {
    expect(RedactOptionsSchema.parse(REDACT_DEFAULT_OPTIONS)).toEqual(REDACT_DEFAULT_OPTIONS);
    expect(REDACT_DEFAULT_OPTIONS.defaultMode).toBe('mosaic');
    expect(REDACT_DEFAULT_OPTIONS.modes).toContain('pixelate');
  });

  it('offer every region shape', () => {
    expect(REDACT_DEFAULT_OPTIONS.shapes).toEqual(['rect', 'ellipse', 'path']);
  });
});

describe('redact ellipse and rotation', () => {
  const ellipse = {
    kind: 'ellipse' as const,
    rect: { x: 0.2, y: 0.3, width: 0.4, height: 0.2 },
    rotation: 0.7,
  };
  const add = (region: unknown) =>
    redactAdd.schema.parse({ type: 'redact.add', id: '1', region, mode: 'mosaic', amount: 8 });

  it('accept an ellipse and a turned rect, and check their ranges', () => {
    expect(add(ellipse).region).toEqual(ellipse);
    expect(add({ ...rect, rotation: -1.2 }).region).toEqual({ ...rect, rotation: -1.2 });
    expect(() => add({ ...ellipse, rect: { x: 0.9, y: 0, width: 1.1, height: 0.5 } })).toThrow();
    expect(() => add({ ...ellipse, rect: { x: 0, y: 0, width: 0, height: 0.5 } })).toThrow();
    expect(() => add({ ...ellipse, rotation: Number.POSITIVE_INFINITY })).toThrow();
    expect(() => add({ ...rect, rotation: Number.NaN })).toThrow();
    expect(() => add({ ...ellipse, points: [] })).toThrow();
  });

  it('leave a rotation of 0 out of the plan and pass any other through', () => {
    let h = createHistory(createEditLog(source, registry));
    h = dispatch(h, {
      type: 'redact.add',
      id: 'a',
      region: { ...rect, rotation: 0 },
      mode: 'pixelate',
      amount: 12,
    });
    h = dispatch(h, { type: 'redact.add', id: 'b', region: ellipse, mode: 'blur', amount: 8 });
    h = dispatch(h, {
      type: 'redact.add',
      id: 'c',
      region: { ...ellipse, rotation: 0 },
      mode: 'mosaic',
      amount: 8,
    });
    const params = toPipeline(compile(h.log, registry), registry, ctx)[0]?.params as {
      regions: { region: unknown }[];
    };
    expect(params.regions.map((r) => r.region)).toEqual([
      rect,
      ellipse,
      { kind: 'ellipse', rect: ellipse.rect },
    ]);
  });

  it('read a log written by version 3 with a four-point path unchanged', () => {
    const square = {
      kind: 'path',
      points: [
        [0.1, 0.1],
        [0.3, 0.1],
        [0.3, 0.3],
        [0.1, 0.3],
      ],
    };
    const op = { type: 'redact.add', id: 'a', region: square, mode: 'mosaic', amount: 8 };
    const log = registry.parseEditLog({ version: 1, source, plugins: { redact: 3 }, ops: [op] });
    expect(log.ops).toEqual([op]);
    const params = toPipeline(compile(log, registry), registry, ctx)[0]?.params as {
      regions: { region: unknown }[];
    };
    expect(params.regions[0]?.region).toEqual(square);
  });
});

describe('redact feather', () => {
  const add = (extra: object) =>
    redactAdd.schema.parse({
      type: 'redact.add',
      id: '1',
      region: rect,
      mode: 'mosaic',
      amount: 8,
      ...extra,
    });

  it('accepts a feather of 0 to 512 source px', () => {
    expect(add({ feather: 0 }).feather).toBe(0);
    expect(add({ feather: 512 }).feather).toBe(512);
    expect(() => add({ feather: -1 })).toThrow();
    expect(() => add({ feather: 512.5 })).toThrow();
    expect(() => add({ feather: Number.NaN })).toThrow();
  });

  it('adds and updates a feather, and leaves 0 out of the plan', () => {
    let h = createHistory(createEditLog(source, registry));
    h = dispatch(h, { type: 'redact.add', id: 'a', region: rect, mode: 'blur', amount: 8 });
    h = dispatch(h, {
      type: 'redact.add',
      id: 'b',
      region: rect,
      mode: 'mosaic',
      amount: 8,
      feather: 16,
    });
    h = dispatch(h, { type: 'redact.update', id: 'c', regionId: 'a', feather: 4 });
    h = dispatch(h, { type: 'redact.update', id: 'd', regionId: 'b', feather: 0 });
    h = dispatch(h, { type: 'redact.update', id: 'e', regionId: 'a', amount: 10 });
    const doc = compile(h.log, registry);
    expect(doc.redact.regions.map((r) => r.feather)).toEqual([4, 0]);
    expect(toPipeline(doc, registry, ctx)[0]?.params).toEqual({
      regions: [
        { region: rect, mode: 'blur', amount: 10, feather: 4 },
        { region: rect, mode: 'mosaic', amount: 8 },
      ],
    });
  });

  it('checks the feather against the options with enforce', () => {
    const parse = (options: object, ops: object[]) =>
      createRegistry([redactPlugin.configure({ enforce: true, ...options })]).parseEditLog({
        version: 1,
        source,
        plugins: { redact: 4 },
        ops,
      });
    const addOp = (feather?: number) => ({
      type: 'redact.add',
      id: 'a',
      region: rect,
      mode: 'mosaic',
      amount: 12,
      ...(feather !== undefined && { feather }),
    });
    const range = { featherRange: { min: 0, max: 32, step: 1 } };
    expect(() => parse(range, [addOp(32)])).not.toThrow();
    expect(() => parse(range, [addOp(33)])).toThrow(/feather must stay within 0..32/);
    expect(() =>
      parse(range, [addOp(), { type: 'redact.update', id: 'b', regionId: 'a', feather: 40 }]),
    ).toThrow(/feather/);
    // A range above 0: an add without a feather is a hard edge, outside it.
    const soft = { featherRange: { min: 4, max: 32, step: 1 }, defaultFeather: 8 };
    expect(() => parse(soft, [addOp()])).toThrow(/feather/);
    expect(() => parse(soft, [addOp(8)])).not.toThrow();
    expect(() => parse({ feather: false }, [addOp(2)])).toThrow(/soft edges are disabled/);
    expect(() => parse({ feather: false }, [addOp(0)])).not.toThrow();
  });

  it('rejects a default feather outside featherRange', () => {
    expect(() => redactPlugin.configure({ defaultFeather: 600 })).toThrow();
    expect(() =>
      redactPlugin.configure({ defaultFeather: 2, featherRange: { min: 4, max: 32, step: 1 } }),
    ).toThrow();
    expect(() =>
      redactPlugin.configure({ defaultFeather: 8, featherRange: { min: 4, max: 32, step: 1 } }),
    ).not.toThrow();
  });

  it('with enforce and feather off, rejects a soft default feather', () => {
    expect(() =>
      redactPlugin.configure({ enforce: true, feather: false, defaultFeather: 4 }),
    ).toThrow(/defaultFeather: must be 0 when feather is off with enforce/);
    expect(() =>
      redactPlugin.configure({ enforce: true, feather: false, defaultFeather: 0 }),
    ).not.toThrow();
    // Without enforce the soft-edge control only shapes the tool.
    expect(() => redactPlugin.configure({ feather: false, defaultFeather: 4 })).not.toThrow();
  });

  it('with feather off, does not check defaultFeather against featherRange', () => {
    const range = { featherRange: { min: 4, max: 32, step: 1 } };
    expect(() =>
      redactPlugin.configure({ enforce: true, feather: false, defaultFeather: 0, ...range }),
    ).not.toThrow();
    expect(() =>
      redactPlugin.configure({ feather: false, defaultFeather: 0, ...range }),
    ).not.toThrow();
    // With the control on, the range still applies.
    expect(() => redactPlugin.configure({ defaultFeather: 0, ...range })).toThrow(
      /defaultFeather must lie within featherRange/,
    );
  });
});
