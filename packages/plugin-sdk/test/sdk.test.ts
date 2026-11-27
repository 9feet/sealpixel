import type { OperationBase } from '@sealpixel/core';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  AreaSchema,
  areaToPlan,
  defineOperation,
  definePlugin,
  MAX_AREA_ROTATION,
} from '../src/index.js';
import { boxBlur3, boxBlurPass, buildLut, roundHalfAwayFromZero, toByte } from '../src/math.js';

interface InvertDoc {
  enabled: boolean;
}
interface InvertSetOp extends OperationBase<'acme.invert.set'> {
  enabled: boolean;
}

const invertSet = defineOperation<InvertDoc, InvertSetOp>({
  type: 'acme.invert.set',
  schema: z.object({
    type: z.literal('acme.invert.set'),
    id: z.string(),
    at: z.number().optional(),
    enabled: z.boolean(),
  }),
  reduce: (slice, op) => ({ ...slice, enabled: op.enabled }),
});

describe('defineOperation / definePlugin', () => {
  it('accepts a well-formed plugin', () => {
    const plugin = definePlugin({
      id: 'acme.invert',
      version: 1,
      operations: [invertSet],
      initialDocument: { enabled: false },
      stage: { name: 'acme.invert', order: 150 },
      toPlan: (slice) => (slice.enabled ? {} : null),
      kernel: { kind: 'js', run: (img) => img },
    });
    expect(plugin.id).toBe('acme.invert');
    const next = invertSet.reduce(
      { enabled: false },
      { type: 'acme.invert.set', id: '1', enabled: true },
    );
    expect(next.enabled).toBe(true);
    expect(
      invertSet.schema.parse({ type: 'acme.invert.set', id: '1', enabled: false }).enabled,
    ).toBe(false);
  });

  it('rejects ops outside the plugin namespace and bad ids', () => {
    expect(() =>
      definePlugin({
        id: 'Acme',
        version: 1,
        operations: [],
        initialDocument: {},
        stage: { name: 'x', order: 1 },
        toPlan: () => null,
        kernel: { kind: 'core' },
      }),
    ).toThrow(/lowercase/);
    expect(() =>
      definePlugin({
        id: 'other',
        version: 1,
        operations: [invertSet],
        initialDocument: { enabled: false },
        stage: { name: 'x', order: 1 },
        toPlan: () => null,
        kernel: { kind: 'core' },
      }),
    ).toThrow(/must start with "other\."/);
    expect(() => defineOperation({ type: 'flat', schema: z.any(), reduce: (s) => s })).toThrow(
      /namespaced/,
    );
  });
});

describe('math helpers match the Rust core rules', () => {
  it('rounds half away from zero', () => {
    expect(roundHalfAwayFromZero(2.5)).toBe(3);
    expect(roundHalfAwayFromZero(-2.5)).toBe(-3);
    expect(toByte(0.5)).toBe(128);
    expect(buildLut((x) => x)[200]).toBe(200);
  });

  it('box blur matches the Rust reference cases', () => {
    const dst = new Uint16Array(3);
    boxBlurPass(new Uint16Array([0, 300, 0]), dst, 3, 1, 1);
    expect(Array.from(dst)).toEqual([100, 100, 100]);
    const plane = new Uint16Array(20).fill(700);
    boxBlur3(plane, 5, 4, 2);
    expect(plane.every((v) => v === 700)).toBe(true);
  });
});

describe('AreaSchema', () => {
  const rect = { x: 0.1, y: 0.2, width: 0.3, height: 0.4 };
  it('accepts a rect, an ellipse and a path inside the image', () => {
    expect(AreaSchema.parse({ kind: 'rect', rect, rotation: 0.5 })).toEqual({
      kind: 'rect',
      rect,
      rotation: 0.5,
    });
    expect(AreaSchema.parse({ kind: 'ellipse', rect })).toEqual({ kind: 'ellipse', rect });
    const points = [
      [0, 0],
      [1, 0],
      [0.5, 1],
    ];
    expect(AreaSchema.parse({ kind: 'path', points })).toEqual({ kind: 'path', points });
  });

  it('rejects a rect outside the image, a turn that is not finite and a short path', () => {
    const bad = [
      { kind: 'ellipse', rect: { ...rect, width: 0 } },
      { kind: 'rect', rect: { ...rect, x: -0.1 } },
      { kind: 'rect', rect, rotation: Number.POSITIVE_INFINITY },
      // Finite, but past one full turn: the render core takes the angle as f32.
      { kind: 'rect', rect, rotation: 1e39 },
      { kind: 'ellipse', rect, rotation: -1e7 },
      { kind: 'ellipse', rect, rotation: MAX_AREA_ROTATION + 1e-9 },
      { kind: 'ellipse', rect, points: [] },
      {
        kind: 'path',
        points: [
          [0, 0],
          [1, 1],
        ],
      },
      { kind: 'circle', rect },
    ];
    for (const area of bad) expect(() => AreaSchema.parse(area)).toThrow();
  });

  it('leaves a rotation of 0 out of the plan', () => {
    expect(areaToPlan({ kind: 'rect', rect, rotation: 0 })).toEqual({ kind: 'rect', rect });
    expect(areaToPlan({ kind: 'ellipse', rect, rotation: -1 })).toEqual({
      kind: 'ellipse',
      rect,
      rotation: -1,
    });
  });
});
