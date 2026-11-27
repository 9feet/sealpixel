import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  AssetOptionSchema,
  ColorSchema,
  colorFromHex,
  HexColorSchema,
  inPalette,
  operationBaseShape,
  requireInRange,
  sameColor,
  withinRange,
} from '../src/index.js';

describe('operationBaseShape', () => {
  const schema = z.object({ type: z.literal('acme.set'), ...operationBaseShape }).strict();
  it('takes an id and an optional at', () => {
    expect(schema.safeParse({ type: 'acme.set', id: 'a' }).success).toBe(true);
    expect(schema.safeParse({ type: 'acme.set', id: 'a', at: 5 }).success).toBe(true);
  });
  it('rejects an empty id and a non-numeric at', () => {
    expect(schema.safeParse({ type: 'acme.set', id: '' }).success).toBe(false);
    expect(schema.safeParse({ type: 'acme.set', id: 'a', at: 'now' }).success).toBe(false);
  });
});

describe('colours', () => {
  it('ColorSchema takes four channels in 0..1', () => {
    expect(ColorSchema.safeParse([0, 0.5, 1, 1]).success).toBe(true);
    expect(ColorSchema.safeParse([0, 0, 1.1, 1]).success).toBe(false);
    expect(ColorSchema.safeParse([0, 0, 1]).success).toBe(false);
  });
  it('HexColorSchema takes #rrggbb and #rrggbbaa only', () => {
    expect(HexColorSchema.safeParse('#ff00AA').success).toBe(true);
    expect(HexColorSchema.safeParse('#ff00aa80').success).toBe(true);
    const bad = HexColorSchema.safeParse('#fff');
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0]?.message).toBe('hex colour');
  });
  it('colorFromHex converts with alpha 1 by default', () => {
    expect(colorFromHex('#ff0000')).toEqual([1, 0, 0, 1]);
    expect(colorFromHex('#00ff0080')).toEqual([0, 1, 0, 128 / 255]);
  });
  it('sameColor allows less than 1.5/255 per channel', () => {
    expect(sameColor([1, 0, 0, 1], [1 - 1 / 255, 0, 0, 1])).toBe(true);
    expect(sameColor([1, 0, 0, 1], [1 - 2 / 255, 0, 0, 1])).toBe(false);
  });
  it('inPalette matches a colour against hex swatches', () => {
    expect(inPalette(['#000000', '#ff0000'], [1, 0, 0, 1])).toBe(true);
    expect(inPalette(['#000000'], [1, 0, 0, 1])).toBe(false);
    expect(inPalette([], [1, 0, 0, 1])).toBe(false);
  });
});

describe('AssetOptionSchema', () => {
  const hash = 'a'.repeat(64);
  it('takes id and hash with an optional url and label', () => {
    expect(AssetOptionSchema.safeParse({ id: 'x', hash }).success).toBe(true);
    expect(AssetOptionSchema.safeParse({ id: 'x', hash, url: '/x.png', label: 'X' }).success).toBe(
      true,
    );
  });
  it('rejects a bad hash and unknown keys', () => {
    expect(AssetOptionSchema.safeParse({ id: 'x', hash: 'A'.repeat(64) }).success).toBe(false);
    expect(AssetOptionSchema.safeParse({ id: 'x', hash, size: 1 }).success).toBe(false);
  });
});

describe('ranges', () => {
  it('withinRange includes both bounds with a 1e-9 tolerance', () => {
    const r = { min: 0, max: 1 };
    expect(withinRange(0, r)).toBe(true);
    expect(withinRange(1 + 1e-10, r)).toBe(true);
    expect(withinRange(-1e-6, r)).toBe(false);
    expect(withinRange(1.01, r)).toBe(false);
  });
  it('requireInRange adds an issue at the path only outside the range', () => {
    const schema = z
      .object({ value: z.number(), range: z.object({ min: z.number(), max: z.number() }) })
      .superRefine((o, ctx) => requireInRange(ctx, o.value, o.range, ['value'], 'out of range'));
    expect(schema.safeParse({ value: 5, range: { min: 0, max: 10 } }).success).toBe(true);
    const bad = schema.safeParse({ value: 11, range: { min: 0, max: 10 } });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues).toMatchObject([{ path: ['value'], message: 'out of range' }]);
  });
});
