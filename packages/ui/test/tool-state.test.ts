import type { Rect } from '@sealpixel/core';
import { CROP_DEFAULT_OPTIONS, REDACT_DEFAULT_OPTIONS } from '@sealpixel/plugins';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UiToolContext } from '../src/tool.js';
import { cropTool } from '../src/tools/crop.js';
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

/**
 * The value bound to `attr` on the element whose static markup contains
 * `marker`, such as the click handler of the button `data-action="rotate-right"`.
 */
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

/** A context as one editor builds it: its own session, document and options. */
function context(
  owner: object,
  tool: 'redact' | 'crop',
  doc: Record<string, unknown>,
  stage: Partial<UiToolContext['stage']> = {},
): UiToolContext {
  const options = tool === 'redact' ? REDACT_DEFAULT_OPTIONS : CROP_DEFAULT_OPTIONS;
  return bindToolContext(owner, {
    session: {
      getDocument: () => doc,
      setPreviewTransform: () => {},
    },
    state: { source: { id: 'image', width: 100, height: 100 }, preview: null },
    document: doc,
    options: () => options,
    t: (key: string) => key,
    dispatch: () => {},
    refresh: () => {},
    hint: () => {},
    clipPreview: () => {},
    animateNextView: () => {},
    leave: () => {},
    stage: { width: 100, height: 100, zoom: 1, geometry: null, ...stage },
  } as unknown as UiToolContext);
}

/** The redact mode button that shows as pressed. */
function pressedMode(ctx: UiToolContext): unknown {
  const button = templates(redactTool.panel(ctx)).find(
    (t) => t.strings[0]?.includes('data-mode=') && t.values[1] === true,
  );
  return button?.values[0];
}

describe('tool state of two editors', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the redact mode pick in the editor where the user made it', () => {
    const a = context({}, 'redact', { redact: { regions: [] } });
    const b = context({}, 'redact', { redact: { regions: [] } });
    const pick = templates(redactTool.panel(a)).find(
      (t) => t.strings[0]?.includes('data-mode=') && t.values[0] === 'pixelate',
    );
    const click = pick?.values[2] as () => void;
    click();
    expect(pressedMode(a)).toBe('pixelate');
    expect(pressedMode(b)).toBe(REDACT_DEFAULT_OPTIONS.defaultMode);
  });

  it('draws the crop of each editor while the other waits for a turned preview', () => {
    // Both stages show a preview of the same geometry, so only the owner tells them apart.
    const geometry = {};
    const crop = (rect: Rect) => ({
      crop: { rotation: 0, flipX: false, flipY: false, rect, aspect: null },
    });
    const a = context({}, 'crop', crop({ x: 0.1, y: 0.1, width: 0.5, height: 0.5 }), {
      geometry,
    } as Partial<UiToolContext['stage']>);
    const b = context({}, 'crop', crop({ x: 0.2, y: 0.3, width: 0.4, height: 0.4 }), {
      geometry,
    } as Partial<UiToolContext['stage']>);
    // A quarter turn in editor A keeps A's old rect on screen until its preview lands.
    (bound(cropTool.panel(a), 'data-action="rotate-right"', '@click') as () => void)();
    expect(bound(cropTool.overlay?.(a), 'data-handle="move"', 'x')).toBeCloseTo(10);
    expect(bound(cropTool.overlay?.(b), 'data-handle="move"', 'x')).toBeCloseTo(20);
    expect(bound(cropTool.overlay?.(b), 'data-handle="move"', 'y')).toBeCloseTo(30);
    cropTool.deactivate?.(a);
  });
});
