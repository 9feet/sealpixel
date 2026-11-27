import type { PluginOptionsMap } from '@sealpixel/core';
import {
  createEditorSession,
  type EditorSession,
  type ExportResult,
  type SealpixelError,
  type SessionOptions,
  type SessionState,
  type SourceDescriptor,
} from '@sealpixel/core';
import '@sealpixel/element';
import type { AnyPlugin, AssetResolver, OutputOptions, Renderer } from '@sealpixel/core';
import type { SealpixelEditor as SealpixelEditorElement } from '@sealpixel/element';
import type { UiTool } from '@sealpixel/ui';
import {
  type App,
  defineComponent,
  h,
  onScopeDispose,
  type PropType,
  type ShallowRef,
  shallowRef,
} from 'vue';

export type { EditorSession, SessionOptions, SessionState } from '@sealpixel/core';

export interface EditLogState {
  log: unknown;
  index: number;
}

/**
 * `<SealpixelEditor>` for Vue 3. `v-model:editLog` gives controlled mode; without
 * it the editor owns the log and emits `change`. Add `sealpixel-editor` to your
 * compiler's `isCustomElement` when you also use the raw tag in templates.
 */
export const SealpixelEditor = defineComponent({
  name: 'SealpixelEditor',
  props: {
    src: {
      type: [Object, String] as PropType<File | Blob | Uint8Array | string | null>,
      default: null,
    },
    editLog: { type: Object as PropType<EditLogState | null>, default: undefined },
    defaultEditLog: { type: Object as PropType<EditLogState | null>, default: undefined },
    plugins: { type: Array as PropType<readonly AnyPlugin[] | null>, default: null },
    pluginOptions: { type: Object as PropType<PluginOptionsMap | null>, default: null },
    renderer: { type: Object as PropType<Renderer | null>, default: null },
    assets: { type: Object as PropType<AssetResolver | null>, default: null },
    session: { type: Object as PropType<EditorSession | null>, default: null },
    limits: { type: Object as PropType<SessionOptions['limits'] | null>, default: null },
    output: { type: Object as PropType<OutputOptions>, default: () => ({ format: 'image/png' }) },
    theme: { type: String as PropType<'dark' | 'light' | 'auto'>, default: 'dark' },
    showExport: { type: String as PropType<'auto' | 'always' | 'never'>, default: 'auto' },
    showDownload: { type: String as PropType<'always' | 'never'>, default: 'always' },
    showHistory: { type: String as PropType<'all' | 'buttons' | 'none'>, default: 'all' },
    downloadLabel: { type: String as PropType<string | null>, default: null },
    locale: { type: String, default: 'en' },
    dictionary: { type: Object as PropType<Record<string, string> | null>, default: null },
    tools: { type: Object as PropType<Record<string, UiTool> | null>, default: null },
    activeTool: { type: String as PropType<string | null>, default: null },
  },
  emits: {
    'update:editLog': (_state: EditLogState) => true,
    change: (_state: EditLogState) => true,
    process: (_result: ExportResult) => true,
    error: (_error: SealpixelError) => true,
    ready: () => true,
    load: (_descriptor: SourceDescriptor) => true,
  },
  // The `expose` option, unlike an `expose()` call, types the template ref.
  expose: ['element', 'getSession', 'getEditLog', 'undo', 'redo', 'export', 'download'],
  setup() {
    const element = shallowRef<SealpixelEditorElement | null>(null);
    return {
      element,
      getSession: (): EditorSession | undefined => element.value?.getSession(),
      getEditLog: (): ReturnType<EditorSession['getEditLog']> | undefined =>
        element.value?.getEditLog(),
      undo: (): void => element.value?.undo(),
      redo: (): void => element.value?.redo(),
      export: (output?: OutputOptions): Promise<ExportResult> | undefined =>
        element.value?.export(output),
      download: (
        options?: Parameters<SealpixelEditorElement['download']>[0],
      ): ReturnType<SealpixelEditorElement['download']> | undefined =>
        element.value?.download(options),
    };
  },
  render() {
    // The element shows Export in `auto` mode while a `sealpixel:process`
    // listener exists, so listen only when the parent listens to `process`.
    const parent = this.$.vnode.props as { onProcess?: unknown; onProcessOnce?: unknown } | null;
    const listensToProcess = Boolean(parent?.onProcess || parent?.onProcessOnce);
    return h('sealpixel-editor', {
      ref: 'element',
      theme: this.theme,
      'show-export': this.showExport,
      'show-download': this.showDownload,
      'show-history': this.showHistory,
      'download-label': this.downloadLabel ?? undefined,
      '.src': this.src,
      '.editLog': this.editLog,
      '.defaultEditLog': this.defaultEditLog,
      '.plugins': this.plugins,
      '.pluginOptions': this.pluginOptions,
      '.renderer': this.renderer,
      '.assets': this.assets,
      '.session': this.session,
      '.limits': this.limits,
      '.output': this.output,
      '.locale': this.locale,
      '.dictionary': this.dictionary,
      '.tools': this.tools,
      '.activeTool': this.activeTool,
      'onSealpixel:change': (e: CustomEvent<EditLogState>) => {
        this.$emit('update:editLog', e.detail);
        this.$emit('change', e.detail);
      },
      ...(listensToProcess
        ? {
            'onSealpixel:process': (e: CustomEvent<ExportResult>) =>
              this.$emit('process', e.detail),
          }
        : {}),
      'onSealpixel:error': (e: CustomEvent<SealpixelError>) => this.$emit('error', e.detail),
      'onSealpixel:ready': () => this.$emit('ready'),
      'onSealpixel:load': (e: CustomEvent<SourceDescriptor>) => this.$emit('load', e.detail),
    });
  },
});

// #region headless
/** Headless composable: a session whose state is a shallow ref, disposed with the scope. */
export function useSealpixel(options: SessionOptions): {
  session: EditorSession;
  state: ShallowRef<SessionState>;
} {
  const session = createEditorSession(options);
  const state = shallowRef(session.getState());
  const unsubscribe = session.subscribe((s) => {
    state.value = s;
  });
  onScopeDispose(() => {
    unsubscribe();
    session.dispose();
  });
  return { session, state };
}
// #endregion headless

/** `app.use(Sealpixel)` registers `<SealpixelEditor>` globally. */
export const Sealpixel = {
  install(app: App) {
    app.component('SealpixelEditor', SealpixelEditor);
  },
};
