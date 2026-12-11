import { REDACT_DEFAULT_OPTIONS, type RedactOptions } from '@sealpixel/plugins';
import { nothing } from 'lit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UiToolContext } from '../src/tool.js';
import { bindToolContext } from '../src/tools/instance-state.js';
import { redactTool } from '../src/tools/redact.js';

interface Template {
  strings: readonly string[];
  values: unknown[];
}

const isTemplate = (v: unknown): v is Template =>
  !!v && typeof v === 'object' && 'strings' in v && 'values' in v;

/** Every template inside a rendered value, depth first. */
function templates(value: unknown, out: Template[] = []): Template[] {
  if (Array.isArray(value)) for (const v of value) templates(v, out);
  else if (isTemplate(value)) {
    out.push(value);
    templates(value.values, out);
  }
  return out;
}

/** The value bound to `attr` on the element whose static markup contains `marker`. */
function bound(value: unknown, marker: string, attr: string): unknown {
  for (const t of templates(value)) {
    let markup = '';
    for (let i = 0; i < t.values.length; i++) {
      markup += t.strings[i];
      const tag = markup.slice(markup.lastIndexOf('<'));
      if (tag.includes(marker) && markup.endsWith(` ${attr}=`)) return t.values[i];
      markup += '\u0000';
    }
  }
  throw new Error(`no ${attr} on ${marker}`);
}

/** True when some template has static markup that contains `marker`. */
const has = (value: unknown, marker: string) =>
  templates(value).some((t) => t.strings.some((s) => s.includes(marker)));

type Op = Record<string, unknown>;

/** A redact context on a stage of 200 by 100 pixels; `ops` collects what it dispatches. */
function context(regions: unknown[], options: Partial<RedactOptions> = {}) {
  const ops: Op[] = [];
  const doc = { redact: { regions } };
  const ctx = bindToolContext({}, {
    session: { getDocument: () => doc, setPreviewTransform: () => {} },
    state: { source: { id: 'image', width: 200, height: 100 }, preview: null },
    document: doc,
    options: () => ({ ...REDACT_DEFAULT_OPTIONS, ...options }),
    t: (key: string) => key,
    dispatch: (op: Op) => ops.push(op),
    refresh: () => {},
    hint: () => {},
    clipPreview: () => {},
    animateNextView: () => {},
    leave: () => {},
    stage: {
      width: 200,
      height: 100,
      zoom: 1,
      geometry: null,
      toImage: (x: number, y: number) => ({ x, y }),
    },
  } as unknown as UiToolContext);
  return { ctx, ops };
}

const region = (id: string, r: unknown) => ({ id, region: r, mode: 'mosaic', amount: 12 });
const box = { x: 0.25, y: 0.2, width: 0.5, height: 0.4 };
const RECT = '<rect data-interactive data-region';
const ELLIPSE = '<ellipse data-interactive data-region';
const PATH = '<path data-interactive data-region';

describe('redact overlay', () => {
  it('draws an unturned rect with no transform', () => {
    const { ctx } = context([region('a', { kind: 'rect', rect: box })]);
    const view = redactTool.overlay?.(ctx);
    expect(bound(view, RECT, 'x')).toBeCloseTo(50);
    expect(bound(view, RECT, 'width')).toBeCloseTo(100);
    expect(bound(view, RECT, 'transform')).toBe(nothing);
    expect(bound(view, RECT, 'aria-label')).toBe('redact.region');
  });

  it('turns a rect about its centre', () => {
    const { ctx } = context([region('a', { kind: 'rect', rect: box, rotation: Math.PI / 4 })]);
    expect(bound(redactTool.overlay?.(ctx), RECT, 'transform')).toBe('rotate(45 100 40)');
  });

  it('draws an ellipse, turned, and never reads points', () => {
    const { ctx } = context([region('a', { kind: 'ellipse', rect: box, rotation: -Math.PI / 4 })]);
    const view = redactTool.overlay?.(ctx);
    expect(bound(view, ELLIPSE, 'cx')).toBeCloseTo(100);
    expect(bound(view, ELLIPSE, 'cy')).toBeCloseTo(40);
    expect(bound(view, ELLIPSE, 'rx')).toBeCloseTo(50);
    expect(bound(view, ELLIPSE, 'ry')).toBeCloseTo(20);
    expect(bound(view, ELLIPSE, 'transform')).toBe('rotate(-45 100 40)');
    expect(bound(view, ELLIPSE, 'aria-label')).toBe('redact.region');
  });

  it('draws a path through its points', () => {
    const points = [
      [0.1, 0.1],
      [0.5, 0.1],
      [0.3, 0.6],
    ];
    const { ctx } = context([region('a', { kind: 'path', points })]);
    expect(bound(redactTool.overlay?.(ctx), PATH, 'd')).toBe('M20 10 L100 10 L60 60 Z');
  });

  it('shows the handles of a selected ellipse', () => {
    const { ctx } = context([region('a', { kind: 'ellipse', rect: box, rotation: 0.3 })]);
    (bound(redactTool.overlay?.(ctx), ELLIPSE, '@focus') as () => void)();
    const view = redactTool.overlay?.(ctx);
    expect(has(view, 'data-handle="rotate"')).toBe(true);
    expect(bound(view, 'data-handle="rotate"', 'aria-valuenow')).toBe(17);
  });
});

describe('redact drawing', () => {
  beforeEach(() => {
    vi.stubGlobal('window', new EventTarget());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const pointer = (type: string, x: number, y: number) =>
    Object.assign(new Event(type), { clientX: x, clientY: y });

  /** Picks `shape` in the panel, then drags on the canvas from (20, 10) to (120, 60). */
  function draw(ctx: UiToolContext, shape: string) {
    const button = templates(redactTool.panel(ctx)).find(
      (t) => t.strings[0]?.includes('data-shape=') && t.values[0] === shape,
    );
    if (!button) throw new Error(`no ${shape} button`);
    (button.values[2] as () => void)();
    const down = bound(redactTool.overlay?.(ctx), 'data-canvas', '@pointerdown') as (
      e: unknown,
    ) => void;
    down({
      target: { hasAttribute: () => false },
      clientX: 20,
      clientY: 10,
      stopPropagation: () => {},
      preventDefault: () => {},
    });
    window.dispatchEvent(pointer('pointermove', 120, 60));
    window.dispatchEvent(pointer('pointerup', 120, 60));
  }

  it('draws an ellipse with the ellipse button', () => {
    const { ctx, ops } = context([]);
    draw(ctx, 'ellipse');
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({
      type: 'redact.add',
      region: { kind: 'ellipse', rect: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 } },
    });
    expect(ops[0]).not.toHaveProperty('feather');
  });

  it('gives a new region defaultFeather, kept within featherRange', () => {
    const { ctx, ops } = context([], { defaultFeather: 6 });
    draw(ctx, 'rect');
    expect(ops[0]).toMatchObject({ region: { kind: 'rect' }, feather: 6 });
  });
});

describe('redact soft-edge control', () => {
  const slider = (ctx: UiToolContext, attr: string) =>
    bound(redactTool.panel(ctx), 'data-param="feather"', attr);

  it('shows the range and defaultFeather', () => {
    const { ctx } = context([], { defaultFeather: 4, featherRange: { min: 0, max: 40, step: 2 } });
    expect(slider(ctx, '.value')).toBe(4);
    expect(slider(ctx, '.min')).toBe(0);
    expect(slider(ctx, '.max')).toBe(40);
    expect(slider(ctx, '.step')).toBe(2);
  });

  it('is hidden when the feather option is off', () => {
    const { ctx } = context([], { feather: false });
    expect(has(redactTool.panel(ctx), 'data-param="feather"')).toBe(false);
  });

  it('sets the soft edge of the selected region', () => {
    const { ctx, ops } = context([region('a', { kind: 'rect', rect: box })]);
    (bound(redactTool.overlay?.(ctx), RECT, '@focus') as () => void)();
    expect(slider(ctx, '.value')).toBe(0);
    (slider(ctx, '@commit') as (e: CustomEvent<number>) => void)({
      detail: 9,
    } as CustomEvent<number>);
    expect(ops).toEqual([
      { type: 'redact.update', id: expect.any(String), regionId: 'a', feather: 9 },
    ]);
  });
});
