import {
  compile,
  createEditLog,
  createHistory,
  createRegistry,
  dispatch,
  toPipeline,
} from '@sealpixel/core';
import { describe, expect, it } from 'vitest';
import { type WatermarkSource, watermarkPlugin, watermarkSet } from '../src/index.js';

const registry = createRegistry([watermarkPlugin]);
const source = { id: 's', width: 100, height: 50 };
const ctx = { logical: source, actual: source, scale: 1, mode: 'truth' as const };

describe('watermark plugin', () => {
  it('needs a source first, then merges settings', () => {
    expect(() =>
      watermarkSet.schema.parse({ type: 'watermark.set', id: '1', anchor: 'middle' }),
    ).toThrow();
    let h = createHistory(createEditLog(source, registry));
    h = dispatch(h, { type: 'watermark.set', id: 'a', anchor: 'tl' });
    expect(toPipeline(compile(h.log, registry), registry, ctx)).toEqual([]);
    h = dispatch(h, {
      type: 'watermark.set',
      id: 'b',
      source: { kind: 'text', text: 'hi', font: 'font.roboto', color: [1, 1, 1, 1] },
    });
    h = dispatch(h, {
      type: 'watermark.set',
      id: 'c',
      tile: { gapX: 10, gapY: 10, rotation: 0.3 },
      opacity: 0.4,
    });
    expect(toPipeline(compile(h.log, registry), registry, ctx)).toEqual([
      {
        kind: 'core',
        name: 'watermark',
        order: 700,
        params: {
          source: { kind: 'text', text: 'hi', font: 'font.roboto', color: [1, 1, 1, 1] },
          anchor: 'br',
          margin: 16,
          scale: 0.2,
          opacity: 0.4,
          tile: { gapX: 10, gapY: 10, rotation: 0.3 },
        },
      },
    ]);
    h = dispatch(h, { type: 'watermark.set', id: 'd', tile: null });
    expect(
      (toPipeline(compile(h.log, registry), registry, ctx)[0] as { params: { tile?: unknown } })
        .params.tile,
    ).toBeUndefined();
    h = dispatch(h, { type: 'watermark.clear', id: 'e' });
    expect(toPipeline(compile(h.log, registry), registry, ctx)).toEqual([]);
  });

  const text: WatermarkSource = {
    kind: 'text',
    text: 'hi',
    font: 'font.roboto',
    color: [1, 1, 1, 1],
  };
  const logWith = (op: Record<string, unknown>) => ({
    version: 1,
    source,
    plugins: { watermark: 1 },
    ops: [{ type: 'watermark.set', id: 'a', source: text, ...op }],
  });

  it('applies anchors, ranges and kinds only with enforce', () => {
    // The op schema allows scale up to 4; the default options only shape the slider.
    for (const scale of [0.01, 1.5]) {
      expect(createRegistry([watermarkPlugin]).safeParseEditLog(logWith({ scale })).ok).toBe(true);
    }
    const narrowed = createRegistry([
      watermarkPlugin.configure({ anchors: ['tl'], text: false, image: true }),
    ]);
    expect(narrowed.safeParseEditLog(logWith({ anchor: 'br', scale: 1.5 })).ok).toBe(true);

    const enforced = createRegistry([watermarkPlugin.configure({ enforce: true })]);
    const issue = (op: Record<string, unknown>) => {
      const r = enforced.safeParseEditLog(logWith(op));
      return r.ok ? null : r.issues[0]?.message;
    };
    expect(issue({ scale: 0.2 })).toBeNull();
    expect(issue({ scale: 1.5 })).toMatch(/scale must stay within 0\.02\.\.1/);
    expect(
      createRegistry([
        watermarkPlugin.configure({ enforce: true, anchors: ['br'], text: false }),
      ]).safeParseEditLog(logWith({})).ok,
    ).toBe(false);
  });

  it('with enforce, rejects effective defaults that validate would reject on load', () => {
    const cases: [Record<string, unknown>, RegExp][] = [
      [{ anchors: ['tl', 'tr'] }, /defaults\.anchor: .*"br"/],
      [{ scaleRange: { min: 0.3, max: 1, step: 0.01 } }, /defaults\.scale: .*0\.3\.\.1/],
      [{ opacityRange: { min: 0.8, max: 1, step: 0.01 } }, /defaults\.opacity: .*0\.8\.\.1/],
      [{ text: false, defaults: { source: text } }, /defaults\.source: .*text/],
    ];
    for (const [options, message] of cases) {
      const withSource = { defaults: { source: text }, ...options };
      expect(() => watermarkPlugin.configure({ ...withSource, enforce: true })).toThrow(message);
      expect(() => watermarkPlugin.configure(withSource)).not.toThrow();
    }
    // Defaults that fit the options produce an initial op that validate accepts.
    const plugin = watermarkPlugin.configure({
      enforce: true,
      anchors: ['tl', 'tr'],
      scaleRange: { min: 0.3, max: 1, step: 0.01 },
      opacityRange: { min: 0.8, max: 1, step: 0.01 },
      defaults: { source: text, anchor: 'tr', scale: 0.4, opacity: 0.9 },
    });
    const reg = createRegistry([plugin]);
    const [op] = reg.initialOps(source);
    expect(
      reg.validateOperation({ ...op, id: 'x' } as never, reg.initialDocument(), source),
    ).toBeNull();
  });

  it('keeps the lock independent of enforce', () => {
    const locked = createRegistry([
      watermarkPlugin.configure({ lock: true, defaults: { source: text } }),
    ]);
    expect(locked.safeParseEditLog(logWith({})).ok).toBe(true);
    expect(locked.safeParseEditLog(logWith({ scale: 0.5 })).ok).toBe(false);
  });

  it('with enforce, checks the watermark a set stores, not only the fields it names', () => {
    const reg = createRegistry([
      watermarkPlugin.configure({
        enforce: true,
        anchors: ['tl'],
        defaults: { source: text, anchor: 'tl' },
      }),
    ]);
    // On an empty slice the reducer fills `anchor: 'br'`, not `defaults.anchor`.
    expect(reg.safeParseEditLog(logWith({})).ok).toBe(false);
    expect(
      reg.validateOperation(
        { type: 'watermark.set', id: 'a', source: text } as never,
        reg.initialDocument(),
        source,
      ),
    ).toMatch(/anchor "br" is not offered/);
    expect(reg.safeParseEditLog(logWith({ anchor: 'tl' })).ok).toBe(true);
    // A set without a source on an empty slice stores nothing; its named fields still count.
    expect(
      reg.validateOperation(
        { type: 'watermark.set', id: 'a', anchor: 'br' } as never,
        reg.initialDocument(),
        source,
      ),
    ).toMatch(/anchor "br" is not offered/);
  });
});
