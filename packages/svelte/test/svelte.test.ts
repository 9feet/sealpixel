import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { allPlugins, type SealpixelEditor as SealpixelEditorElement } from '@sealpixel/element';
import { type ComponentProps, flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SealpixelEditor from '../src/SealpixelEditor.svelte';
import { reactiveProps } from './props.svelte.js';

const png = new Uint8Array(
  readFileSync(join(import.meta.dirname, '../../../fixtures/images/landscape-120x80.png')),
);

let component: ReturnType<typeof render> | null = null;
let target: HTMLElement | null = null;

function render(props: ComponentProps<typeof SealpixelEditor>) {
  target = document.createElement('div');
  document.body.append(target);
  const editor = mount(SealpixelEditor, { target, props });
  component = editor;
  flushSync();
  return editor;
}

function editorElement(): SealpixelEditorElement {
  const el = target?.querySelector('sealpixel-editor');
  if (!el) throw new Error('no <sealpixel-editor> rendered');
  return el as SealpixelEditorElement;
}

/** Resolves with the next `sealpixel:load` of the element. */
function nextLoad(el: SealpixelEditorElement): Promise<void> {
  return new Promise((resolve, reject) => {
    el.addEventListener('sealpixel:load', () => resolve(), { once: true });
    el.addEventListener('sealpixel:error', (e) => reject((e as CustomEvent).detail), {
      once: true,
    });
  });
}

/** The edit-log state with one op that the user did not make. */
const edited = {
  log: {
    version: 1,
    source: { id: 'landscape', width: 120, height: 80 },
    plugins: { finetune: 1 },
    ops: [{ type: 'finetune.set', id: 'test-1', params: { contrast: 0.2 } }],
  },
  index: 1,
};

afterEach(() => {
  if (component) unmount(component);
  target?.remove();
  component = null;
  target = null;
});

describe('SealpixelEditor', () => {
  it('calls onready for the session the element creates on connection', async () => {
    const onready = vi.fn();
    render({ onready });
    await editorElement().updateComplete;
    expect(onready).toHaveBeenCalledTimes(1);
  });

  it('calls onready once with custom plugins', async () => {
    const onready = vi.fn();
    // No flushSync: Svelte applies the props in its own microtask, as in an app.
    target = document.createElement('div');
    document.body.append(target);
    component = mount(SealpixelEditor, { target, props: { plugins: allPlugins, onready } });
    const el = editorElement();
    await el.updateComplete;
    expect(el.plugins).toBe(allPlugins);
    expect(onready).toHaveBeenCalledTimes(1);
  });

  it('calls onready once when other props change later', async () => {
    const onready = vi.fn();
    // A new callback re-runs the effect that attaches the listeners.
    const props = reactiveProps({ onready, onerror: () => {} });
    render(props);
    await editorElement().updateComplete;
    props.onerror = () => {};
    flushSync();
    await editorElement().updateComplete;
    expect(onready).toHaveBeenCalledTimes(1);
  });

  it('keeps the selected tool when another prop changes', () => {
    const props = reactiveProps({ activeTool: 'crop' as string | null, locale: 'en' });
    render(props);
    const el = editorElement();
    expect(el.activeTool).toBe('crop');
    el.activeTool = 'filter'; // what the toolbar does when the user picks a tool
    props.locale = 'de';
    flushSync();
    expect(el.locale).toBe('de');
    expect(el.activeTool).toBe('filter');
    props.activeTool = 'redact';
    flushSync();
    expect(el.activeTool).toBe('redact');
  });

  it('calls onchange with the log of every change', () => {
    const onchange = vi.fn();
    render({ onchange });
    const detail = { log: { version: 1, ops: [] }, index: 0 };
    editorElement().dispatchEvent(new CustomEvent('sealpixel:change', { detail }));
    expect(onchange).toHaveBeenCalledWith(detail);
  });

  it('exports export through bind:this', async () => {
    const editor = render({});
    expect(typeof editor.export).toBe('function');
    // Without an image, the session rejects the export.
    await expect(editor.export({ format: 'image/png' })).rejects.toMatchObject({
      name: 'NO_SOURCE',
    });
  });

  it('leaves the element uncontrolled without editLog, so a new src loads an empty log', async () => {
    const props = reactiveProps({ src: png as Uint8Array | null });
    render(props);
    const el = editorElement();
    await nextLoad(el);
    el.dispatchEvent(new CustomEvent('sealpixel:change', { detail: edited }));
    flushSync();
    expect(el.editLog).toBeUndefined();
    const loaded = nextLoad(el);
    props.src = png.slice();
    flushSync();
    await loaded;
    const ops = el.getEditLog()?.log.ops ?? [];
    expect(ops.some((op) => op.id === 'test-1')).toBe(false);
  });

  it('updates the bound editLog on change and passes parent writes to the element', () => {
    // `mount` with `$state` props behaves like `bind:editLog`.
    const props = reactiveProps({ editLog: undefined as typeof edited | undefined });
    render(props);
    const el = editorElement();
    el.dispatchEvent(new CustomEvent('sealpixel:change', { detail: edited }));
    flushSync();
    expect(props.editLog).toEqual(edited);
    const next = { ...edited, index: 0 };
    props.editLog = next;
    flushSync();
    expect(el.editLog).toEqual(next);
  });
});
