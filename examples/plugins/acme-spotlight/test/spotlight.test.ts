import { compile, createEditLog, createHistory, createRegistry, dispatch } from '@sealpixel/core';
import { describe, expect, it } from 'vitest';
import { spotlight, spotlightPlugin } from '../src/index.js';

describe('acme.spotlight', () => {
  it('keeps the centre and darkens the corners deterministically', () => {
    const img = { width: 40, height: 40, data: new Uint8Array(40 * 40 * 4).fill(200) };
    const out = spotlight(img, { cx: 0.5, cy: 0.5, rx: 0.25, ry: 0.25, dim: 0.5 });
    const px = (x: number, y: number) => out.data[(y * 40 + x) * 4] as number;
    expect(px(20, 20)).toBe(200);
    expect(px(1, 1)).toBe(100);
    expect(
      Array.from(spotlight(img, { cx: 0.5, cy: 0.5, rx: 0.25, ry: 0.25, dim: 0.5 }).data),
    ).toEqual(Array.from(out.data));
  });

  it('merges partial sets and clears', () => {
    const registry = createRegistry([spotlightPlugin]);
    let h = createHistory(createEditLog({ id: 's', width: 10, height: 10 }, registry));
    h = dispatch(h, { type: 'acme.spotlight.set', id: 'a', dim: 0.9 });
    h = dispatch(h, { type: 'acme.spotlight.set', id: 'b', cx: 0.2 });
    expect(compile(h.log, registry)['acme.spotlight'].spot).toEqual({
      cx: 0.2,
      cy: 0.5,
      rx: 0.3,
      ry: 0.3,
      dim: 0.9,
    });
    h = dispatch(h, { type: 'acme.spotlight.clear', id: 'c' });
    expect(compile(h.log, registry)['acme.spotlight'].spot).toBeNull();
  });
});
