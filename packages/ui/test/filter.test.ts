import type { EditLog, RgbaBuffer } from '@sealpixel/core';
import { FILTER_DEFAULT_OPTIONS } from '@sealpixel/plugins';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { UiToolContext } from '../src/tool.js';
import { filterTool } from '../src/tools/filter.js';

/**
 * A canvas stand-in: the data URL names the first pixel that was drawn, so a
 * thumbnail tells which image it came from.
 */
function fakeDocument() {
  return {
    createElement: () => {
      let first = '';
      return {
        width: 0,
        height: 0,
        getContext: () => ({
          createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
          putImageData: (img: { data: Uint8ClampedArray }) => {
            first = Array.from(img.data.slice(0, 4)).join(',');
          },
        }),
        toDataURL: () => `data:test;${first}`,
      };
    },
  };
}

const solid = (rgba: [number, number, number, number]): RgbaBuffer => {
  const data = new Uint8Array(4 * 4 * 4);
  for (let i = 0; i < data.length; i += 4) data.set(rgba, i);
  return { width: 4, height: 4, data };
};

/** A freshly loaded source: a new descriptor object, as the session sets on every load. */
function context(hash: string | undefined, image: RgbaBuffer): UiToolContext {
  const source = { id: 'image', width: 4, height: 4, ...(hash === undefined ? {} : { hash }) };
  const log = { version: 1, source, plugins: {}, ops: [] } as unknown as EditLog;
  return {
    state: { source, history: { log }, preview: { image } },
    document: { filter: { preset: null, matrix: null, strength: 1 } },
    options: () => ({ ...FILTER_DEFAULT_OPTIONS, thumbnails: true }),
    t: (key: string) => key,
    dispatch: () => {},
    refresh: () => {},
  } as unknown as UiToolContext;
}

/** Every thumbnail URL inside a rendered panel. */
function thumbnails(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string' && value.startsWith('data:')) out.push(value);
  else if (Array.isArray(value)) for (const v of value) thumbnails(v, out);
  else if (value && typeof value === 'object' && 'values' in value) {
    thumbnails((value as { values: unknown[] }).values, out);
  }
  return out;
}

describe('filter thumbnails', () => {
  const saved = (globalThis as { document?: unknown }).document;
  beforeEach(() => {
    (globalThis as { document?: unknown }).document = fakeDocument();
  });
  afterEach(() => {
    (globalThis as { document?: unknown }).document = saved;
  });

  it('come from the new image when a new source has the same log', () => {
    const red = thumbnails(filterTool.panel(context('hash-red', solid([255, 0, 0, 255]))));
    expect(red.length).toBeGreaterThan(0);
    // The "none" tile shows the source unchanged.
    expect(red[0]).toBe('data:test;255,0,0,255');

    const blue = thumbnails(filterTool.panel(context('hash-blue', solid([0, 0, 255, 255]))));
    expect(blue[0]).toBe('data:test;0,0,255,255');
  });

  it('come from the new image when it has the same id and no hash', () => {
    const green = thumbnails(filterTool.panel(context(undefined, solid([0, 255, 0, 255]))));
    expect(green[0]).toBe('data:test;0,255,0,255');

    const gray = thumbnails(filterTool.panel(context(undefined, solid([90, 90, 90, 255]))));
    expect(gray[0]).toBe('data:test;90,90,90,255');
  });
});
