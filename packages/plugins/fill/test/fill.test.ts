import {
  compile,
  createEditLog,
  createHistory,
  createRegistry,
  dispatch,
  toPipeline,
} from '@sealpixel/core';
import { cropPlugin } from '@sealpixel/plugin-crop';
import { describe, expect, it } from 'vitest';
import { fillPlugin, fillSet } from '../src/index.js';

const registry = createRegistry([fillPlugin, cropPlugin]);
const source = { id: 's', width: 10, height: 10 };
const ctx = { logical: source, actual: source, scale: 1, mode: 'truth' as const };

describe('fill plugin', () => {
  it('validates colours', () => {
    expect(fillSet.schema.parse({ type: 'fill.set', id: '1', color: [1, 0, 0, 1] }).color).toEqual([
      1, 0, 0, 1,
    ]);
    expect(() =>
      fillSet.schema.parse({ type: 'fill.set', id: '1', color: [2, 0, 0, 1] }),
    ).toThrow();
    expect(fillSet.schema.parse({ type: 'fill.set', id: '1', color: null }).color).toBeNull();
  });

  it('merges into the crop stage after the crop plugin', () => {
    let h = createHistory(createEditLog(source, registry));
    h = dispatch(h, { type: 'fill.set', id: 'a', color: [0, 1, 0, 1] });
    expect(toPipeline(compile(h.log, registry), registry, ctx)).toEqual([
      { kind: 'core', name: 'crop', order: 410, params: { fill: [0, 1, 0, 1] } },
    ]);
    h = dispatch(h, { type: 'crop.set', id: 'b', rotation: 0.2 });
    const [stage] = toPipeline(compile(h.log, registry), registry, ctx);
    expect(stage).toMatchObject({ name: 'crop', params: { rotation: 0.2, fill: [0, 1, 0, 1] } });
  });

  it('with enforce, rejects a default colour outside the palette', () => {
    expect(() =>
      fillPlugin.configure({ palette: ['#ffffff'], default: '#000000', enforce: true }),
    ).toThrow(/default: .*palette/);
    // Without enforce, or with an empty palette, validate accepts every colour.
    expect(() => fillPlugin.configure({ palette: ['#ffffff'], default: '#000000' })).not.toThrow();
    expect(() => fillPlugin.configure({ default: '#000000', enforce: true })).not.toThrow();
    // A default that matches a swatch in another spelling is accepted, as validate accepts it.
    const plugin = fillPlugin.configure({
      palette: ['#FFFFFF', '#000000'],
      default: '#000000ff',
      enforce: true,
    });
    const reg = createRegistry([plugin, cropPlugin]);
    const [op] = reg.initialOps(source);
    expect(
      reg.validateOperation({ ...op, id: 'x' } as never, reg.initialDocument(), source),
    ).toBeNull();
  });
});
