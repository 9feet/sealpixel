import {
  compile,
  createEditLog,
  createHistory,
  createRegistry,
  dispatch,
  toPipeline,
} from '@sealpixel/core';
import { describe, expect, it } from 'vitest';
import { DEFAULT_FINETUNE, finetunePlugin, finetuneRange, finetuneSet } from '../src/index.js';

const registry = createRegistry([finetunePlugin]);
const source = { id: 's', width: 10, height: 10 };
const ctx = { logical: source, actual: source, scale: 1, mode: 'truth' as const };

describe('finetune plugin', () => {
  it('validates ranges', () => {
    expect(
      finetuneSet.schema.parse({ type: 'finetune.set', id: '1', params: { brightness: 0.5 } })
        .params,
    ).toEqual({ brightness: 0.5 });
    expect(() =>
      finetuneSet.schema.parse({ type: 'finetune.set', id: '1', params: { brightness: 2 } }),
    ).toThrow();
    expect(() =>
      finetuneSet.schema.parse({ type: 'finetune.set', id: '1', params: { gamma: 0 } }),
    ).toThrow();
    expect(() =>
      finetuneSet.schema.parse({ type: 'finetune.set', id: '1', params: { hue: 1 } }),
    ).toThrow();
  });

  it('merges params and emits only non-identity values', () => {
    let h = createHistory(createEditLog(source, registry));
    h = dispatch(h, { type: 'finetune.set', id: 'a', params: { brightness: 0.2, gamma: 1.5 } });
    h = dispatch(h, { type: 'finetune.set', id: 'b', params: { brightness: 0 } });
    const doc = compile(h.log, registry);
    expect(doc.finetune).toEqual({ ...DEFAULT_FINETUNE, gamma: 1.5 });
    expect(toPipeline(doc, registry, ctx)).toEqual([
      { kind: 'core', name: 'color', order: 450, params: { gamma: 1.5 } },
    ]);
    h = dispatch(h, { type: 'finetune.reset', id: 'c' });
    expect(toPipeline(compile(h.log, registry), registry, ctx)).toEqual([]);
  });

  it('rejects a range that leaves the op schema bounds of its control', () => {
    // A slider past the op schema writes ops that no parser accepts again.
    expect(() =>
      finetunePlugin.configure({ ranges: { gamma: { min: 0.1, max: 20, step: 0.1 } } }),
    ).toThrow(/ranges\.gamma: .*0\.1\.\.10/);
    expect(() =>
      finetunePlugin.configure({ ranges: { brightness: { min: -3, max: 3, step: 0.1 } } }),
    ).toThrow(/ranges\.brightness: .*-1\.\.1/);
    expect(() =>
      finetunePlugin.configure({ ranges: { exposure: { min: -3, max: 3, step: 0.1 } } }),
    ).not.toThrow();
    // Every range the configured plugin reports accepts its own ends.
    const plugin = finetunePlugin.configure({
      ranges: { gamma: { min: 0.5, max: 10, step: 0.1 } },
    });
    const r = finetuneRange(plugin.options, 'gamma');
    for (const v of [r.min, r.max]) {
      expect(() =>
        finetuneSet.schema.parse({ type: 'finetune.set', id: '1', params: { gamma: v } }),
      ).not.toThrow();
    }
  });

  it('with enforce, rejects defaults that the plugin itself would reject on load', () => {
    expect(() =>
      finetunePlugin.configure({
        controls: ['brightness'],
        defaults: { gamma: 1.5 },
        enforce: true,
      }),
    ).toThrow(/defaults\.gamma: .*not in controls/);
    expect(() =>
      finetunePlugin.configure({
        ranges: { brightness: { min: 0, max: 0.5, step: 0.01 } },
        defaults: { brightness: 0.8 },
        enforce: true,
      }),
    ).toThrow(/defaults\.brightness: .*0\.\.0\.5/);
    // Without enforce, validate accepts every op, so the defaults cannot fail on load.
    expect(() =>
      finetunePlugin.configure({ controls: ['brightness'], defaults: { gamma: 1.5 } }),
    ).not.toThrow();
    // Every accepted configuration produces initial ops that its own validate accepts.
    const plugin = finetunePlugin.configure({
      controls: ['brightness', 'gamma'],
      ranges: { brightness: { min: 0, max: 0.5, step: 0.01 } },
      defaults: { brightness: 0.5, gamma: 1.5 },
      enforce: true,
    });
    const reg = createRegistry([plugin]);
    for (const op of reg.initialOps(source)) {
      expect(
        reg.validateOperation({ ...op, id: 'x' } as never, reg.initialDocument(), source),
      ).toBeNull();
    }
  });
});
