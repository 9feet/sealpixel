import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SealpixelEditor as SealpixelEditorElement } from '@sealpixel/element';
import { allPlugins, defaultPlugins } from '@sealpixel/element';
import { act, createElement, createRef, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type EditorSession, SealpixelEditor, useSealpixelSession } from '../src/index.js';

// React warns unless the environment declares that it drives updates through act().
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const png = new Uint8Array(
  readFileSync(join(import.meta.dirname, '../../../fixtures/images/landscape-120x80.png')),
);

let root: Root | null = null;
let container: HTMLElement | null = null;

async function render(node: ReturnType<typeof createElement>): Promise<void> {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(node));
}

let probedSession: EditorSession | null = null;

// A component defined at module level keeps its identity across renders.
function Probe() {
  probedSession = useSealpixelSession({
    plugins: defaultPlugins,
    preview: { debounceMs: 0 },
  }).session;
  return null;
}

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  probedSession = null;
});

describe('useSealpixelSession', () => {
  it('returns a live session under StrictMode, so the preview arrives', async () => {
    await render(createElement(StrictMode, null, createElement(Probe)));
    const live = probedSession;
    if (!live) throw new Error('the hook returned no session');
    // A disposed session never settles, so bound the wait instead of relying on the test timeout.
    const settled = await act(async () => {
      await live.load(png, { id: 'landscape' });
      return Promise.race([
        live.whenIdle().then(() => true),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 2000)),
      ]);
    });
    expect(settled).toBe(true);
    expect(live.getState().previewPending).toBe(false);
    expect(live.getState().preview?.image.width).toBe(120);
  });
});

describe('SealpixelEditor', () => {
  it('calls onReady for the session the element creates on connection', async () => {
    const onReady = vi.fn();
    await render(createElement(SealpixelEditor, { onReady }));
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('calls onReady once under StrictMode', async () => {
    const onReady = vi.fn();
    await render(createElement(StrictMode, null, createElement(SealpixelEditor, { onReady })));
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('calls onReady once with custom plugins', async () => {
    const onReady = vi.fn();
    const ref = createRef<SealpixelEditorElement>();
    await render(createElement(SealpixelEditor, { ref, plugins: allPlugins, onReady }));
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(ref.current?.plugins).toBe(allPlugins);
  });

  it('passes a controlled editLog to the element and calls onChange', async () => {
    const onChange = vi.fn();
    const ref = createRef<SealpixelEditorElement>();
    const editLog = { log: { version: 1, ops: [] }, index: 0 };
    await render(createElement(SealpixelEditor, { ref, editLog, onChange }));
    const el = ref.current;
    if (!el) throw new Error('no element');
    expect(el.editLog).toBe(editLog);
    const detail = { log: { version: 1, ops: [] }, index: 0 };
    el.dispatchEvent(new CustomEvent('sealpixel:change', { detail }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]?.[0].detail).toBe(detail);
  });

  it('passes a prop update after mount to the element', async () => {
    const ref = createRef<SealpixelEditorElement>();
    await render(createElement(SealpixelEditor, { ref, locale: 'en' }));
    await act(async () => root?.render(createElement(SealpixelEditor, { ref, locale: 'de' })));
    expect(ref.current?.locale).toBe('de');
  });

  it('disposes the session on unmount', async () => {
    const ref = createRef<SealpixelEditorElement>();
    await render(createElement(SealpixelEditor, { ref }));
    const session = ref.current?.getSession();
    if (!session) throw new Error('no session');
    const dispose = vi.spyOn(session, 'dispose');
    await act(async () => root?.unmount());
    root = null;
    // The element releases its session in a microtask after it leaves the document.
    await Promise.resolve();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('forwards its ref to the element', async () => {
    const ref = createRef<SealpixelEditorElement>();
    await render(createElement(SealpixelEditor, { ref }));
    expect(ref.current?.localName).toBe('sealpixel-editor');
  });
});
