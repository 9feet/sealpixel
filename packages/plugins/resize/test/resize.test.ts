import {
  compile,
  createEditLog,
  createHistory,
  createRegistry,
  dispatch,
  toPipeline,
} from '@sealpixel/core';
import { describe, expect, it } from 'vitest';
import { resizePlugin, resizeSet } from '../src/index.js';

const registry = createRegistry([resizePlugin]);
const source = { id: 's', width: 10, height: 10 };
const ctx = { logical: source, actual: source, scale: 1, mode: 'truth' as const };

describe('resize plugin', () => {
  it('validates targets', () => {
    expect(resizeSet.schema.parse({ type: 'resize.set', id: '1', width: 100 }).width).toBe(100);
    expect(() => resizeSet.schema.parse({ type: 'resize.set', id: '1', width: 0 })).toThrow();
    expect(() => resizeSet.schema.parse({ type: 'resize.set', id: '1', width: 10.5 })).toThrow();
    expect(() => resizeSet.schema.parse({ type: 'resize.set', id: '1', fit: 'stretch' })).toThrow();
  });

  it('merges, clears when both sides are null, and emits the stage', () => {
    let h = createHistory(createEditLog(source, registry));
    h = dispatch(h, { type: 'resize.set', id: 'a', width: 200, fit: 'cover' });
    h = dispatch(h, { type: 'resize.set', id: 'b', height: 100, upscale: true });
    expect(toPipeline(compile(h.log, registry), registry, ctx)).toEqual([
      {
        kind: 'core',
        name: 'resize',
        order: 800,
        params: { width: 200, height: 100, fit: 'cover', upscale: true },
      },
    ]);
    h = dispatch(h, { type: 'resize.set', id: 'c', width: null, height: null });
    expect(compile(h.log, registry).resize.target).toBeNull();
    h = dispatch(h, { type: 'resize.set', id: 'd', width: 50 });
    h = dispatch(h, { type: 'resize.clear', id: 'e' });
    expect(toPipeline(compile(h.log, registry), registry, ctx)).toEqual([]);
  });

  const tall = { id: 't', width: 2000, height: 8000 };
  const logOf = (...ops: Record<string, unknown>[]) => ({
    version: 1,
    source: tall,
    plugins: { resize: 1 },
    ops: ops.map((op, i) => ({ type: 'resize.set', id: `o${i}`, ...op })),
  });
  const firstIssue = (
    reg: ReturnType<typeof createRegistry>,
    ...ops: Record<string, unknown>[]
  ) => {
    const r = reg.safeParseEditLog(logOf(...ops));
    return r.ok ? null : (r.issues[0]?.message ?? '');
  };

  it('with enforce and max, bounds both sides of the output, not only the typed field', () => {
    const reg = createRegistry([
      resizePlugin.configure({ max: { width: 800, height: 800 }, upscale: false, enforce: true }),
    ]);
    // One side derives the other from the aspect ratio: 2000x8000 at width 800 is 800x3200.
    expect(firstIssue(reg, { width: 800 })).toMatch(/both width and height/);
    expect(firstIssue(reg, { height: 800 })).toMatch(/both width and height/);
    expect(firstIssue(reg, { width: 800, height: 800 })).toBeNull();
    // A later set that names one side keeps the other from the target.
    expect(firstIssue(reg, { width: 800, height: 800 }, { width: 600 })).toBeNull();
    expect(firstIssue(reg, { width: 800, height: 800 }, { height: null })).toMatch(
      /both width and height/,
    );
    expect(firstIssue(reg, { width: 900, height: 800 })).toMatch(/width exceeds 800/);
    // Without max, one side is fine.
    const free = createRegistry([resizePlugin.configure({ enforce: true })]);
    expect(firstIssue(free, { width: 800 })).toBeNull();
  });

  it('with enforce, checks the fit the target resolves to, not only a typed fit', () => {
    const reg = createRegistry([
      resizePlugin.configure({ fits: ['cover'], defaultFit: 'cover', enforce: true }),
    ]);
    // A new target without a fit resolves to contain.
    expect(firstIssue(reg, { width: 100, height: 100 })).toMatch(/fit "contain" is not offered/);
    expect(firstIssue(reg, { width: 100, height: 100, fit: 'cover' })).toBeNull();
    expect(firstIssue(reg, { width: 100, height: 100, fit: 'cover' }, { width: 50 })).toBeNull();
    expect(firstIssue(reg, { width: 100, height: 100, fit: 'fill' })).toMatch(
      /fit "fill" is not offered/,
    );
  });

  it('with enforce and max, rejects presets that validate would reject', () => {
    const max = { width: 800, height: 800 };
    expect(() =>
      resizePlugin.configure({ max, enforce: true, presets: [{ label: 'Wide', width: 800 }] }),
    ).toThrow(/presets\.0: needs both width and height/);
    expect(() =>
      resizePlugin.configure({
        max,
        enforce: true,
        presets: [{ label: 'Big', width: 1000, height: 800 }],
      }),
    ).toThrow(/presets\.0: must stay within max 800x800/);
    expect(() =>
      resizePlugin.configure({ max, presets: [{ label: 'Wide', width: 800 }] }),
    ).not.toThrow();
    expect(() =>
      resizePlugin.configure({
        max,
        enforce: true,
        presets: [{ label: 'Square', width: 800, height: 800 }],
      }),
    ).not.toThrow();
  });
});
