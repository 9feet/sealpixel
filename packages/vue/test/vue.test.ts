import { allPlugins, type SealpixelEditor as SealpixelEditorElement } from '@sealpixel/element';
import type { UiTool } from '@sealpixel/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type App,
  createApp,
  defineComponent,
  h,
  nextTick,
  type ShallowRef,
  useTemplateRef,
} from 'vue';
import { SealpixelEditor } from '../src/index.js';

let app: App | null = null;
let container: HTMLElement | null = null;

function mount(render: () => ReturnType<typeof h>): void {
  container = document.createElement('div');
  document.body.append(container);
  app = createApp({ render });
  app.mount(container);
}

function editorElement(): SealpixelEditorElement {
  const el = container?.querySelector('sealpixel-editor');
  if (!el) throw new Error('no <sealpixel-editor> rendered');
  return el as SealpixelEditorElement;
}

/** Whether the element's toolbar shows Export, which `show-export="auto"` ties to a `sealpixel:process` listener. */
async function exportShown(): Promise<boolean> {
  const el = editorElement();
  await el.updateComplete;
  const nav = el.shadowRoot?.querySelector('sealpixel-nav') as { showExport?: boolean } | null;
  if (!nav) throw new Error('no <sealpixel-nav> rendered');
  return nav.showExport === true;
}

afterEach(() => {
  app?.unmount();
  container?.remove();
  app = null;
  container = null;
});

describe('SealpixelEditor', () => {
  it('emits ready for the session the element creates on connection', async () => {
    const onReady = vi.fn();
    mount(() => h(SealpixelEditor, { onReady }));
    await editorElement().updateComplete;
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('passes tools to the element', () => {
    const tools = { finetune: () => ({ id: 'finetune' }) } as unknown as Record<string, UiTool>;
    mount(() => h(SealpixelEditor, { tools }));
    expect(editorElement().tools).toBe(tools);
  });

  it('hides Export in auto mode when the parent does not listen to process', async () => {
    mount(() => h(SealpixelEditor));
    expect(await exportShown()).toBe(false);
  });

  it('shows Export in auto mode when the parent listens to process', async () => {
    mount(() => h(SealpixelEditor, { onProcess: () => {} }));
    expect(await exportShown()).toBe(true);
  });

  it('exposes typed methods through a template ref', async () => {
    const captured: {
      editor: Readonly<ShallowRef<InstanceType<typeof SealpixelEditor> | null>> | null;
    } = { editor: null };
    const Host = defineComponent({
      setup() {
        captured.editor = useTemplateRef<InstanceType<typeof SealpixelEditor>>('editor');
        return () => h(SealpixelEditor, { ref: 'editor' });
      },
    });
    mount(() => h(Host));
    await nextTick();
    const api = captured.editor?.value;
    if (!api) throw new Error('the template ref is empty');
    // Every call below also has to type-check: the typecheck script covers this file.
    expect(api.element).toBe(editorElement());
    expect(api.getSession()).toBe(editorElement().getSession());
    expect(api.getEditLog()).toEqual(editorElement().getEditLog());
    api.undo();
    api.redo();
    // Without an image, export and download reject with the session's error.
    await expect(api.export({ format: 'image/png' })).rejects.toMatchObject({ name: 'NO_SOURCE' });
    await expect(api.download()).rejects.toMatchObject({ name: 'NO_SOURCE' });
  });
});

describe('<sealpixel-editor>', () => {
  it('creates one session when the plugins arrive after the connection', async () => {
    // React and Svelte set properties after they insert the element.
    const el = document.createElement('sealpixel-editor') as SealpixelEditorElement;
    const onReady = vi.fn();
    el.addEventListener('sealpixel:ready', onReady);
    document.body.append(el);
    el.plugins = allPlugins;
    await el.updateComplete;
    const session = el.getSession();
    await el.updateComplete;
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(el.getSession()).toBe(session);
    el.remove();
  });
});
