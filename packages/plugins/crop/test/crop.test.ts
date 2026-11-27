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
  CROP_DEFAULT_OPTIONS,
  CropOptionsSchema,
  cropPlugin,
  cropReset,
  cropSet,
  IDENTITY_CROP,
} from '../src/index.js';

const registry = createRegistry([cropPlugin]);
const source = { id: 's', width: 100, height: 50 };
const ctx = { logical: source, actual: source, scale: 1, mode: 'truth' as const };

describe('crop plugin', () => {
  it('validates ops strictly', () => {
    expect(cropSet.schema.parse({ type: 'crop.set', id: '1', rotation: 0.3 }).rotation).toBe(0.3);
    expect(() => cropSet.schema.parse({ type: 'crop.set', id: '1', bogus: 1 })).toThrow();
    expect(() =>
      cropSet.schema.parse({
        type: 'crop.set',
        id: '1',
        rect: { x: 0.5, y: 0, width: 0.6, height: 1 },
      }),
    ).toThrow(/bounds/);
    expect(() =>
      cropSet.schema.parse({ type: 'crop.set', id: '1', rotation: Number.NaN }),
    ).toThrow();
  });

  it('merges partial sets, resets, and contributes only non-identity stages', () => {
    let h = createHistory(createEditLog(source, registry));
    expect(toPipeline(compile(h.log, registry), registry, ctx)).toEqual([]);
    h = dispatch(h, { type: 'crop.set', id: 'a', rotation: 0.5 });
    h = dispatch(h, { type: 'crop.set', id: 'b', flipX: true, aspect: 1.5 });
    const doc = compile(h.log, registry);
    expect(doc.crop).toEqual({ ...IDENTITY_CROP, rotation: 0.5, flipX: true, aspect: 1.5 });
    expect(toPipeline(doc, registry, ctx)).toEqual([
      {
        kind: 'core',
        name: 'crop',
        order: 400,
        params: { rotation: 0.5, flipX: true, flipY: false, rect: IDENTITY_CROP.rect },
      },
    ]);
    h = dispatch(h, { type: 'crop.reset', id: 'c' });
    expect(compile(h.log, registry).crop).toEqual(IDENTITY_CROP);
    expect(cropReset.type).toBe('crop.reset');
  });

  it('keeps the frame on the picture by default and accepts only the two settings for outside', () => {
    expect(CROP_DEFAULT_OPTIONS.outside).toBe('forbid');
    expect(CropOptionsSchema.parse({ ...CROP_DEFAULT_OPTIONS, outside: 'allow' }).outside).toBe(
      'allow',
    );
    expect(() => CropOptionsSchema.parse({ ...CROP_DEFAULT_OPTIONS, outside: 'maybe' })).toThrow();
  });

  describe('circle shape with enforce', () => {
    const circle = createRegistry([cropPlugin.configure({ shape: 'circle', enforce: true })]);
    const violations = (reg: typeof circle, ops: Record<string, unknown>[]) => {
      let h = createHistory(createEditLog(source, reg));
      ops.forEach((op, i) => {
        h = dispatch(h, { id: `o${i}`, ...op } as never);
      });
      return reg.validateDocument(compile(h.log, reg), source);
    };

    it('rejects a final state without the round mask', () => {
      expect(violations(circle, [])).toEqual([
        { plugin: 'crop', message: expect.stringMatching(/no round mask/) },
      ]);
    });

    it('rejects a rect that is not square in pixels', () => {
      // 100x50 source: half the width and the full height is 50x50 px, square.
      const square = { x: 0, y: 0, width: 0.5, height: 1 };
      const wide = { x: 0, y: 0, width: 1, height: 0.5 };
      expect(
        violations(circle, [{ type: 'crop.set', mask: 'circle', aspect: 1, rect: square }]),
      ).toEqual([]);
      expect(
        violations(circle, [{ type: 'crop.set', mask: 'circle', aspect: 1, rect: wide }]),
      ).toEqual([{ plugin: 'crop', message: expect.stringMatching(/circle crop is square/) }]);
    });

    it('accepts the state the initial ops write', () => {
      const ops = circle.initialOps(source);
      expect(violations(circle, ops as Record<string, unknown>[])).toEqual([]);
    });

    it('starts with the largest centred square in pixels on a non-square source', () => {
      const crop = (src: { id: string; width: number; height: number }) => {
        let h = createHistory(createEditLog(src, circle));
        circle.initialOps(src).forEach((op, i) => {
          h = dispatch(h, { id: `i${i}`, ...op } as never);
        });
        return compile(h.log, circle).crop;
      };
      // Landscape 100x50: a 50x50 px square in the middle.
      const landscape = crop(source);
      expect(landscape.mask).toBe('circle');
      expect(landscape.rect).toEqual({ x: 0.25, y: 0, width: 0.5, height: 1 });
      // Portrait 30x120: a 30x30 px square in the middle.
      const portrait = crop({ id: 'p', width: 30, height: 120 });
      expect(portrait.rect).toEqual({ x: 0, y: 0.375, width: 1, height: 0.25 });
      // A square source keeps the full rect.
      expect(crop({ id: 'q', width: 64, height: 64 }).rect).toEqual(IDENTITY_CROP.rect);
    });

    it('rejects the full rect on a non-square source', () => {
      const full = { x: 0, y: 0, width: 1, height: 1 };
      expect(
        violations(circle, [{ type: 'crop.set', mask: 'circle', aspect: 1, rect: full }]),
      ).toEqual([{ plugin: 'crop', message: expect.stringMatching(/circle crop is square/) }]);
    });

    it('checks nothing without enforce', () => {
      const loose = createRegistry([cropPlugin.configure({ shape: 'circle' })]);
      const wide = { x: 0, y: 0, width: 1, height: 0.5 };
      expect(violations(loose, [])).toEqual([]);
      expect(violations(loose, [{ type: 'crop.set', mask: 'circle', rect: wide }])).toEqual([]);
    });
  });
});
