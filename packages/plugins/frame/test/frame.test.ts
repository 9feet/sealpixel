import {
  compile,
  createEditLog,
  createHistory,
  createRegistry,
  dispatch,
  toPipeline,
} from '@sealpixel/core';
import { describe, expect, it } from 'vitest';
import { framePlugin, frameSet } from '../src/index.js';

const registry = createRegistry([framePlugin]);
const source = { id: 's', width: 100, height: 50 };
const ctx = { logical: source, actual: source, scale: 1, mode: 'truth' as const };

describe('frame plugin', () => {
  it('sets with defaults, merges, and clears', () => {
    expect(() => frameSet.schema.parse({ type: 'frame.set', id: '1', style: 'ornate' })).toThrow();
    let h = createHistory(createEditLog(source, registry));
    h = dispatch(h, { type: 'frame.set', id: 'a', style: 'polaroid' });
    h = dispatch(h, { type: 'frame.set', id: 'b', thickness: 10, radius: 3 });
    expect(toPipeline(compile(h.log, registry), registry, ctx)).toEqual([
      {
        kind: 'core',
        name: 'frame',
        order: 600,
        params: { style: 'polaroid', color: [1, 1, 1, 1], thickness: 10, radius: 3 },
      },
    ]);
    h = dispatch(h, { type: 'frame.clear', id: 'c' });
    expect(toPipeline(compile(h.log, registry), registry, ctx)).toEqual([]);
  });

  it('with enforce, checks the frame a set stores, not only the fields it names', () => {
    const enforced = createRegistry([
      framePlugin.configure({
        enforce: true,
        styles: ['inset'],
        defaults: { style: 'inset', color: '#ffffff', thickness: 24, radius: 0 },
      }),
    ]);
    const empty = enforced.initialDocument();
    // On an empty slice the reducer fills `style: 'solid'`, which is not offered.
    expect(
      enforced.validateOperation(
        { type: 'frame.set', id: 'a', color: [0, 0, 0, 1] } as never,
        empty,
        source,
      ),
    ).toMatch(/style "solid" is not offered/);
    expect(
      enforced.validateOperation(
        { type: 'frame.set', id: 'a', style: 'inset', color: [0, 0, 0, 1] } as never,
        empty,
        source,
      ),
    ).toBeNull();
    const narrow = createRegistry([
      framePlugin.configure({
        enforce: true,
        thicknessRange: { min: 4, max: 12, step: 1 },
        defaults: { style: 'solid', color: '#ffffff', thickness: 8, radius: 0 },
      }),
    ]);
    // The reducer fills thickness 24 from DEFAULT_FRAME, outside 4..12.
    expect(
      narrow.validateOperation(
        { type: 'frame.set', id: 'a', style: 'solid' } as never,
        narrow.initialDocument(),
        source,
      ),
    ).toMatch(/thickness must stay within 4\.\.12/);
  });

  it('with enforce and a palette, rejects a colour outside the palette', () => {
    const enforced = createRegistry([
      framePlugin.configure({
        enforce: true,
        palette: ['#000000', '#ffffff'],
        defaults: { style: 'solid', color: '#000000', thickness: 24, radius: 0 },
      }),
    ]);
    const empty = enforced.initialDocument();
    expect(
      enforced.validateOperation(
        { type: 'frame.set', id: 'a', color: [1, 0, 0, 1] } as never,
        empty,
        source,
      ),
    ).toBe('colour is not in the palette');
    expect(
      enforced.validateOperation(
        { type: 'frame.set', id: 'a', color: [0, 0, 0, 1] } as never,
        empty,
        source,
      ),
    ).toBeNull();
    // Without enforce the palette only shapes the tool.
    const free = createRegistry([framePlugin.configure({ palette: ['#000000'] })]);
    expect(
      free.validateOperation(
        { type: 'frame.set', id: 'a', color: [1, 0, 0, 1] } as never,
        free.initialDocument(),
        source,
      ),
    ).toBeNull();
  });

  it('with enforce, rejects defaults outside the ranges or the palette', () => {
    expect(() =>
      framePlugin.configure({ enforce: true, thicknessRange: { min: 4, max: 12, step: 1 } }),
    ).toThrow(/defaults\.thickness: must stay within thicknessRange 4\.\.12 with enforce/);
    expect(() =>
      framePlugin.configure({
        enforce: true,
        radiusRange: { min: 0, max: 16, step: 1 },
        defaults: { style: 'solid', color: '#ffffff', thickness: 24, radius: 32 },
      }),
    ).toThrow(/defaults\.radius: must stay within radiusRange 0\.\.16 with enforce/);
    expect(() => framePlugin.configure({ enforce: true, palette: ['#000000'] })).toThrow(
      /defaults\.color: must be in palette with enforce/,
    );
    // Without enforce the options only shape the tool.
    expect(() =>
      framePlugin.configure({ thicknessRange: { min: 4, max: 12, step: 1 }, palette: ['#000000'] }),
    ).not.toThrow();
  });
});
