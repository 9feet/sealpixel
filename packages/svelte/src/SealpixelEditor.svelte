<script lang="ts">
import '@sealpixel/element';
import type {
  AnyPlugin,
  AssetResolver,
  ExportResult,
  OutputOptions,
  PluginOptionsMap,
  Renderer,
  SealpixelError,
  SessionOptions,
  SourceDescriptor,
} from '@sealpixel/core';
import type { SealpixelEditor as SealpixelEditorElement } from '@sealpixel/element';
import { untrack } from 'svelte';

interface EditLogState {
  log: unknown;
  index: number;
}

let {
  src = null,
  editLog = $bindable(undefined),
  defaultEditLog = undefined,
  plugins = null,
  pluginOptions = null,
  renderer = null,
  assets = null,
  limits = null,
  output = { format: 'image/png' },
  theme = 'dark',
  locale = 'en',
  dictionary = null,
  activeTool = null,
  showExport = 'auto',
  showDownload = 'always',
  showHistory = 'all',
  downloadLabel = null,
  onchange,
  onprocess,
  onerror,
  onload,
  onready,
  class: className = '',
  style = '',
}: {
  src?: File | Blob | Uint8Array | string | null;
  editLog?: EditLogState | undefined;
  defaultEditLog?: EditLogState | undefined;
  plugins?: readonly AnyPlugin[] | null;
  pluginOptions?: PluginOptionsMap | null;
  renderer?: Renderer | null;
  assets?: AssetResolver | null;
  limits?: SessionOptions['limits'] | null;
  output?: OutputOptions;
  theme?: 'dark' | 'light' | 'auto';
  locale?: string;
  dictionary?: Record<string, string> | null;
  activeTool?: string | null;
  showExport?: 'auto' | 'always' | 'never';
  showDownload?: 'always' | 'never';
  showHistory?: 'all' | 'buttons' | 'none';
  downloadLabel?: string | null;
  onchange?: (state: EditLogState) => void;
  onprocess?: (result: ExportResult) => void;
  onerror?: (error: SealpixelError) => void;
  onload?: (descriptor: SourceDescriptor) => void;
  onready?: () => void;
  class?: string;
  style?: string;
} = $props();

let el: SealpixelEditorElement | undefined = $state();

export function getSession() {
  return el?.getSession();
}
export function getEditLog() {
  return el?.getEditLog();
}
export function undo() {
  el?.undo();
}
export function redo() {
  el?.redo();
}
export function download(options?: Parameters<SealpixelEditorElement['download']>[0]) {
  return el?.download(options);
}
// `export` is a reserved word, so the function takes another name inside the component.
function exportImage(output?: OutputOptions) {
  return el?.export(output);
}

export { exportImage as export };

// Property assignments: custom-element properties are objects, not attributes.
$effect(() => {
  if (!el) return;
  el.plugins = plugins;
  el.pluginOptions = pluginOptions;
  el.renderer = renderer;
  el.assets = assets;
  el.limits = limits;
  el.output = output;
  el.locale = locale;
  el.dictionary = dictionary;
  el.setAttribute('show-export', showExport);
  el.setAttribute('show-download', showDownload);
  el.setAttribute('show-history', showHistory);
  if (downloadLabel === null) el.removeAttribute('download-label');
  else el.setAttribute('download-label', downloadLabel);
  el.defaultEditLog = defaultEditLog;
});
// Its own effect: a change of another prop must not undo the tool the user picked.
$effect(() => {
  if (el) el.activeTool = activeTool;
});
$effect(() => {
  if (el) el.src = src;
});
// The log of the last `sealpixel:change`, as the prop reads it back. Not state.
let emitted: EditLogState | undefined;
// Controlled once the parent supplies a log. Without that, the element owns
// its log, and a new `src` loads without the log of the previous image.
let controlled = false;
$effect(() => {
  if (!el || editLog === undefined) return;
  if (editLog !== emitted) controlled = true;
  if (controlled) el.editLog = editLog;
});
// Custom event names contain a colon, which Svelte attributes cannot express.
$effect(() => {
  const node = el;
  if (!node) return;
  const onChange = (e: Event) => {
    const detail = (e as CustomEvent<EditLogState>).detail;
    editLog = detail;
    // A `$bindable` prop reads back as a proxy, so compare with what it returns.
    emitted = untrack(() => editLog);
    onchange?.(detail);
  };
  const onProcess = (e: Event) => onprocess?.((e as CustomEvent<ExportResult>).detail);
  const onError = (e: Event) => onerror?.((e as CustomEvent<SealpixelError>).detail);
  const onLoad = (e: Event) => onload?.((e as CustomEvent<SourceDescriptor>).detail);
  const onReady = () => onready?.();
  node.addEventListener('sealpixel:change', onChange);
  // Only attach when the host handles results: the editor shows Export while someone listens.
  if (onprocess) node.addEventListener('sealpixel:process', onProcess);
  node.addEventListener('sealpixel:error', onError);
  node.addEventListener('sealpixel:load', onLoad);
  node.addEventListener('sealpixel:ready', onReady);
  return () => {
    node.removeEventListener('sealpixel:change', onChange);
    if (onprocess) node.removeEventListener('sealpixel:process', onProcess);
    node.removeEventListener('sealpixel:error', onError);
    node.removeEventListener('sealpixel:load', onLoad);
    node.removeEventListener('sealpixel:ready', onReady);
  };
});
</script>

<sealpixel-editor bind:this={el} {theme} class={className} {style}></sealpixel-editor>
