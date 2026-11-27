import {
  compile,
  createEditLog,
  createHistory,
  createRegistry,
  dispatch,
  toPipeline,
} from '@sealpixel/core';
import { describe, expect, it } from 'vitest';
import { annotateAdd, annotatePlugin, DEFAULT_FONT, fontsUsed } from '../src/index.js';

const registry = createRegistry([annotatePlugin]);
const source = { id: 's', width: 100, height: 50 };
const ctx = { logical: source, actual: source, scale: 1, mode: 'truth' as const };
const stroke = { color: [1, 0, 0, 1] as [number, number, number, number], width: 2 };
const rect = { kind: 'rect' as const, rect: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 }, stroke };
const text = {
  kind: 'text' as const,
  rect: { x: 0, y: 0, width: 1, height: 0.2 },
  text: 'hi',
  font: 'font.roboto',
  size: 12,
  color: [0, 0, 0, 1] as [number, number, number, number],
};

describe('annotate plugin', () => {
  it('validates shapes strictly', () => {
    expect(
      annotateAdd.schema.parse({ type: 'annotate.add', id: '1', shape: rect }).shape.kind,
    ).toBe('rect');
    expect(() =>
      annotateAdd.schema.parse({
        type: 'annotate.add',
        id: '1',
        shape: { kind: 'line', from: [0, 0], to: [1, 1], stroke: { ...stroke, width: 0 } },
      }),
    ).toThrow();
    expect(() =>
      annotateAdd.schema.parse({ type: 'annotate.add', id: '1', shape: { ...text, font: '' } }),
    ).toThrow();
    expect(() =>
      annotateAdd.schema.parse({
        type: 'annotate.add',
        id: '1',
        shape: { kind: 'path', points: [[0, 0]], stroke },
      }),
    ).toThrow();
    expect(() =>
      annotateAdd.schema.parse({ type: 'annotate.add', id: '1', shape: { ...rect, bogus: 1 } }),
    ).toThrow();
  });

  it('adds, updates, reorders, removes and lists fonts', () => {
    let h = createHistory(createEditLog(source, registry));
    h = dispatch(h, { type: 'annotate.add', id: 'a', shape: rect });
    h = dispatch(h, { type: 'annotate.add', id: 'b', shape: text });
    h = dispatch(h, {
      type: 'annotate.update',
      id: 'c',
      shapeId: 'a',
      shape: { ...rect, fill: [0, 0, 1, 0.5] },
    });
    let doc = compile(h.log, registry);
    expect(doc.annotate.shapes.map((s) => s.id)).toEqual(['a', 'b']);
    expect(fontsUsed(doc.annotate)).toEqual(['font.roboto']);
    expect(toPipeline(doc, registry, ctx)).toEqual([
      {
        kind: 'core',
        name: 'annotate',
        order: 300,
        params: { shapes: [{ ...rect, fill: [0, 0, 1, 0.5] }, text] },
      },
    ]);
    h = dispatch(h, { type: 'annotate.reorder', id: 'd', order: ['b', 'a'] });
    doc = compile(h.log, registry);
    expect(doc.annotate.shapes.map((s) => s.id)).toEqual(['b', 'a']);
    h = dispatch(h, { type: 'annotate.remove', id: 'e', shapeId: 'b' });
    expect(compile(h.log, registry).annotate.shapes).toHaveLength(1);
    h = dispatch(h, { type: 'annotate.clear', id: 'f' });
    expect(toPipeline(compile(h.log, registry), registry, ctx)).toEqual([]);
    expect(annotatePlugin.assets).toEqual([DEFAULT_FONT]);
  });

  it('a rect, an ellipse and a text may carry a rotation; enforce rejects it when transform is off', () => {
    const turned = { ...rect, rotation: 0.3 };
    expect(
      annotateAdd.schema.parse({ type: 'annotate.add', id: '1', shape: turned }).shape,
    ).toEqual(turned);
    expect(() =>
      annotateAdd.schema.parse({
        type: 'annotate.add',
        id: '1',
        shape: { kind: 'line', from: [0, 0], to: [1, 1], stroke, rotation: 0.3 },
      }),
    ).toThrow();
    const check = (transform: boolean, shape: unknown) => {
      const registry = createRegistry([annotatePlugin.configure({ enforce: true, transform })]);
      return registry.validateOperation(
        { type: 'annotate.add', id: '1', shape } as never,
        registry.initialDocument(),
        source,
      );
    };
    expect(check(false, turned)).toMatch(/turning/);
    expect(check(false, rect)).toBeNull();
    expect(check(false, { ...rect, rotation: 0 })).toBeNull();
    expect(check(true, turned)).toBeNull();
  });

  it('a turn stays within one full turn either way', () => {
    const add = (rotation: number) => () =>
      annotateAdd.schema.parse({ type: 'annotate.add', id: '1', shape: { ...rect, rotation } });
    expect(add(-2 * Math.PI)).not.toThrow();
    for (const rotation of [1e39, 1e7, 2 * Math.PI + 1e-9]) expect(add(rotation)).toThrow();
  });

  it('a reorder that names an id twice keeps each shape once', () => {
    let h = createHistory(createEditLog(source, registry));
    h = dispatch(h, { type: 'annotate.add', id: 'a', shape: rect });
    h = dispatch(h, { type: 'annotate.add', id: 'b', shape: text });
    h = dispatch(h, { type: 'annotate.reorder', id: 'c', order: ['b', 'a', 'b', 'a'] });
    expect(compile(h.log, registry).annotate.shapes.map((s) => s.id)).toEqual(['b', 'a']);
  });

  it('with enforce, checks a path fill and a text background like any other fill', () => {
    const check = (options: Record<string, unknown>, shape: unknown) => {
      const registry = createRegistry([
        annotatePlugin.configure({
          enforce: true,
          defaultStroke: { color: '#ff0000', width: 2 },
          ...options,
        }),
      ]);
      return registry.validateOperation(
        { type: 'annotate.add', id: '1', shape } as never,
        registry.initialDocument(),
        source,
      );
    };
    const green = [0, 1, 0, 1] as [number, number, number, number];
    const path = {
      kind: 'path' as const,
      points: [
        [0.1, 0.1],
        [0.5, 0.1],
        [0.3, 0.5],
      ] as [number, number][],
      stroke,
      closed: true,
      fill: green,
    };
    const plate = { ...text, color: stroke.color, background: green };
    expect(check({ fill: false }, path)).toMatch(/filled shapes are disabled/);
    expect(check({ fill: false }, plate)).toMatch(/filled shapes are disabled/);
    expect(check({ palette: ['#ff0000'] }, path)).toMatch(/palette/);
    expect(check({ palette: ['#ff0000'] }, plate)).toMatch(/palette/);
    expect(check({ palette: ['#ff0000', '#00ff00'] }, path)).toBeNull();
    expect(check({ palette: ['#ff0000', '#00ff00'] }, plate)).toBeNull();
    const { fill: _f, ...bare } = path;
    const { background: _b, ...plain } = plate;
    expect(check({ fill: false, palette: ['#ff0000'] }, bare)).toBeNull();
    expect(check({ fill: false, palette: ['#ff0000'] }, plain)).toBeNull();
  });

  it('with enforce, rejects a default stroke that validate would reject on the first shape', () => {
    expect(() => annotatePlugin.configure({ palette: ['#ffff00'], enforce: true })).toThrow(
      /defaultStroke\.color: must be in palette/,
    );
    expect(() =>
      annotatePlugin.configure({ widthRange: { min: 8, max: 16, step: 1 }, enforce: true }),
    ).toThrow(/defaultStroke\.width: must stay within widthRange 8\.\.16/);
    expect(() => annotatePlugin.configure({ palette: ['#ffff00'] })).not.toThrow();
    expect(() =>
      annotatePlugin.configure({
        palette: ['#FFFF00'],
        defaultStroke: { color: '#ffff00', width: 8 },
        widthRange: { min: 8, max: 16, step: 1 },
        enforce: true,
      }),
    ).not.toThrow();
  });
});
