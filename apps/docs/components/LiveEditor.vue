<script setup lang="ts">
/**
 * A live editor inside the docs. Rendered client-side only: the wasm and
 * worker need a browser. Each instance loads the fixture on mount. With
 * `options` (a `pluginOptions` map) the editor is configured through the
 * plugins' `configure()`; `editable` adds a JSON field that re-applies the
 * map on every valid change, so a reader can try options on the page.
 */
import { onMounted, ref, shallowRef, watch } from 'vue';

const props = defineProps<{
  src?: string;
  tool?: string;
  editLog?: unknown;
  options?: Record<string, unknown>;
  editable?: boolean;
  height?: string;
  /** Attributes set on the element before it loads, e.g. `{ 'show-history': 'buttons' }`. */
  attrs?: Record<string, string>;
  theme?: string;
  /** Plugin ids to keep (`fill` always stays); all when absent. */
  plugins?: string[];
}>();
const el = shallowRef<HTMLElement | null>(null);
const ready = ref(false);
const text = ref(JSON.stringify(props.options ?? {}, null, 2));
const error = ref('');

type Editor = HTMLElement & {
  src: unknown;
  plugins: readonly { id: string }[] | null;
  activeTool: string | null;
  defaultEditLog: unknown;
  pluginOptions: Record<string, unknown> | null;
};

function apply(json: string) {
  const editor = el.value as Editor | null;
  if (!editor) return;
  try {
    const parsed = json.trim() === '' ? null : (JSON.parse(json) as Record<string, unknown>);
    editor.pluginOptions = parsed;
    error.value = '';
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  }
}

onMounted(async () => {
  const mod = await import('@sealpixel/element');
  const editor = el.value as Editor | null;
  if (!editor) return;
  if (props.plugins) {
    const keep = new Set([...props.plugins, 'fill']);
    editor.plugins = mod.defaultPlugins.filter((p) => keep.has(p.id));
  }
  editor.addEventListener('sealpixel:error', (e) => {
    const detail = (e as CustomEvent<{ message?: string }>).detail;
    if (detail?.message?.includes('options')) error.value = detail.message;
  });
  for (const [k, v] of Object.entries(props.attrs ?? {})) editor.setAttribute(k, v);
  if (props.options) editor.pluginOptions = props.options;
  const url = props.src ?? '/surf-1600x1067.jpg';
  const res = await fetch(url);
  const blob = await res.blob();
  const file = new File([blob], url.split('/').pop() ?? 'image', { type: blob.type });
  if (props.editLog) editor.defaultEditLog = props.editLog;
  if (props.tool) editor.activeTool = props.tool;
  editor.src = file;
  ready.value = true;
});
watch(text, (v) => apply(v));
</script>

<template>
  <ClientOnly>
    <div class="live-editor" :style="height ? { height } : undefined">
      <sealpixel-editor ref="el" :theme="theme ?? 'auto'"></sealpixel-editor>
    </div>
    <details v-if="editable" class="live-options" open>
      <summary>pluginOptions</summary>
      <textarea v-model="text" spellcheck="false" rows="10" aria-label="pluginOptions JSON"></textarea>
      <p v-if="error" class="live-options-error" role="alert">{{ error }}</p>
      <p v-else class="live-options-hint">Edit the JSON: the editor re-creates its session with the new options.</p>
    </details>
  </ClientOnly>
</template>

<style scoped>
.live-options {
  margin: 8px 0 24px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  padding: 8px 12px;
}
.live-options summary {
  cursor: pointer;
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
}
.live-options textarea {
  width: 100%;
  margin-top: 8px;
  font-family: var(--vp-font-family-mono);
  font-size: 12.5px;
  line-height: 1.5;
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  padding: 8px;
  resize: vertical;
}
.live-options-error {
  color: var(--vp-c-danger-1);
  font-size: 12.5px;
  margin: 6px 0 0;
}
.live-options-hint {
  color: var(--vp-c-text-2);
  font-size: 12.5px;
  margin: 6px 0 0;
}
</style>
