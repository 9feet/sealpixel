import { afterEach, describe, expect, it } from 'vitest';
import { startHydration } from '../src/components/hydrate.js';

type Hydrated = HTMLElement & {
  src?: unknown;
  locale?: string;
  defaultEditLog?: unknown;
};

const log = { version: 1, source: { id: 'a', width: 1, height: 1 }, plugins: {}, ops: [] };

/** The markup that SealpixelEditor.astro renders. */
function addEditor(attrs: Record<string, string>): Hydrated {
  const el = document.createElement('sealpixel-editor') as Hydrated;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  document.body.append(el);
  return el;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('startHydration', () => {
  it('hydrates the editors on the first page', () => {
    const el = addEditor({
      'data-src': '/a.png',
      'data-locale': 'de',
      'data-edit-log': JSON.stringify(log),
    });
    startHydration();
    expect(el.src).toBe('/a.png');
    expect(el.locale).toBe('de');
    expect(el.defaultEditLog).toEqual(log);
  });

  it('hydrates the editors of a page that the client router swapped in', () => {
    startHydration();
    // The ClientRouter replaces the body and fires astro:page-load; the module script does not run again.
    const el = addEditor({
      'data-src': '/b.png',
      'data-locale': 'en',
      'data-edit-log': JSON.stringify(log),
    });
    document.dispatchEvent(new Event('astro:page-load'));
    expect(el.src).toBe('/b.png');
    expect(el.defaultEditLog).toEqual(log);
  });

  it('does not initialise the same element twice', () => {
    const el = addEditor({ 'data-src': '/a.png', 'data-locale': 'en' });
    startHydration();
    el.src = 'blob:replaced-by-the-host';
    document.dispatchEvent(new Event('astro:page-load'));
    expect(el.src).toBe('blob:replaced-by-the-host');
  });
});
