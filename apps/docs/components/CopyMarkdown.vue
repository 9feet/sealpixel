<script setup lang="ts">
// Above every doc page: copy the page as Markdown, or open the Markdown.
// scripts/gen-llms.mjs writes `<page>.md` beside each page at build time.
import { useData } from 'vitepress';
import { computed, ref } from 'vue';

// The same URL as the alternate link in the head, see .vitepress/config.mts.
const { page } = useData();
const markdownUrl = computed(() => `/${page.value.relativePath}`);
const state = ref<'idle' | 'copied' | 'failed'>('idle');
let timer: ReturnType<typeof setTimeout> | undefined;
const label = computed(
  () => ({ idle: 'Copy page as Markdown', copied: 'Copied', failed: 'Copy failed' })[state.value],
);

async function copy() {
  const text = fetch(markdownUrl.value).then((response) => {
    if (!response.ok) throw new Error(`${response.status}`);
    return response.text();
  });
  try {
    // A ClipboardItem with a promise keeps the click's user activation in
    // Safari, which drops it across an await before writeText.
    if (typeof ClipboardItem !== 'undefined' && 'write' in navigator.clipboard) {
      const blob = text.then((value) => new Blob([value], { type: 'text/plain' }));
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
    } else {
      await navigator.clipboard.writeText(await text);
    }
    state.value = 'copied';
  } catch {
    state.value = 'failed';
  }
  clearTimeout(timer);
  timer = setTimeout(() => {
    state.value = 'idle';
  }, 2000);
}
</script>

<template>
  <div class="copy-markdown">
    <button type="button" @click="copy">{{ label }}</button>
    <a :href="markdownUrl" target="_blank" rel="noopener">View as Markdown</a>
    <span class="sr-only" aria-live="polite">{{ state === 'idle' ? '' : label }}</span>
  </div>
</template>

<style scoped>
.copy-markdown {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: flex-end;
  margin-bottom: 8px;
  font-size: 13px;
}
.copy-markdown button {
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  padding: 2px 10px;
  color: var(--vp-c-text-2);
}
.copy-markdown button:hover,
.copy-markdown a:hover {
  color: var(--vp-c-brand-1);
}
.copy-markdown a {
  color: var(--vp-c-text-2);
  text-decoration: none;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
</style>
