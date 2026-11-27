import {
  compile,
  createEditLog,
  createHistory,
  createRegistry,
  dispatch,
  toPipeline,
} from '@sealpixel/core';
import { finetunePlugin } from '@sealpixel/plugin-finetune';
import { describe, expect, it } from 'vitest';
import { FILTER_PRESETS, filterPlugin, filterSet } from '../src/index.js';

const registry = createRegistry([filterPlugin, finetunePlugin]);
const source = { id: 's', width: 10, height: 10 };
const ctx = { logical: source, actual: source, scale: 1, mode: 'truth' as const };

describe('filter plugin', () => {
  it('validates presets and custom matrices', () => {
    expect(filterSet.schema.parse({ type: 'filter.set', id: '1', preset: 'sepia' }).preset).toBe(
      'sepia',
    );
    expect(() => filterSet.schema.parse({ type: 'filter.set', id: '1', preset: 'nope' })).toThrow(
      /unknown preset/,
    );
    expect(() => filterSet.schema.parse({ type: 'filter.set', id: '1', preset: 'custom' })).toThrow(
      /needs a matrix/,
    );
    expect(
      filterSet.schema.parse({
        type: 'filter.set',
        id: '1',
        preset: 'custom',
        matrix: FILTER_PRESETS['cool'],
      }).preset,
    ).toBe('custom');
  });

  it('shares the color stage with finetune and merges after it', () => {
    let h = createHistory(createEditLog(source, registry));
    h = dispatch(h, { type: 'finetune.set', id: 'a', params: { contrast: 0.3 } });
    h = dispatch(h, { type: 'filter.set', id: 'b', preset: 'sepia', strength: 0.5 });
    const stages = toPipeline(compile(h.log, registry), registry, ctx);
    expect(stages).toHaveLength(1);
    expect(stages[0]).toMatchObject({
      name: 'color',
      params: { contrast: 0.3, matrix: FILTER_PRESETS['sepia'], strength: 0.5 },
    });
    h = dispatch(h, { type: 'filter.set', id: 'c', preset: null });
    expect(toPipeline(compile(h.log, registry), registry, ctx)[0]).toMatchObject({
      params: { contrast: 0.3 },
    });
  });

  it('rejects names that only exist on the prototype of the preset table', () => {
    for (const preset of ['constructor', 'toString', 'hasOwnProperty', '__proto__']) {
      expect(() => filterSet.schema.parse({ type: 'filter.set', id: '1', preset })).toThrow(
        /unknown preset/,
      );
    }
  });
});
