<script setup lang="ts">
/**
 * Embeds a starter from examples/starters on StackBlitz. StackBlitz installs
 * from npm and opens the public GitHub repository, so the embed is active only
 * when the docs are built with VITE_STACKBLITZ_READY=1 (after the 1.0 publish).
 * Until then the slot shows the same configuration running locally and the
 * link opens the project.
 */
import { onMounted, shallowRef } from 'vue';

const props = withDefaults(defineProps<{ starter: string; file: string; height?: number }>(), {
  height: 640,
});
const repo = '9feet/sealpixel';
const url = `https://stackblitz.com/github/${repo}/tree/main/examples/starters/${props.starter}?file=${encodeURIComponent(props.file)}&terminal=dev`;
const ready =
  (import.meta as unknown as { env: { VITE_STACKBLITZ_READY?: string } }).env
    .VITE_STACKBLITZ_READY === '1';
const host = shallowRef<HTMLElement | null>(null);

onMounted(async () => {
  if (!ready || !host.value) return;
  const sdk = (await import('@stackblitz/sdk')).default;
  await sdk.embedGithubProject(host.value, `${repo}/tree/main/examples/starters/${props.starter}`, {
    openFile: props.file,
    view: 'preview',
    height: props.height,
    hideNavigation: true,
  });
});
</script>

<template>
  <ClientOnly>
    <div class="sb">
      <div class="sb-head">
        <span class="sb-title">Edit this example live</span>
        <a :href="url" rel="noopener" class="sb-link" :data-stackblitz="starter">Open in StackBlitz ↗</a>
      </div>
      <p class="sb-note">
        The runnable project is <code>examples/starters/{{ starter }}</code>.
        <template v-if="!ready"> The embedded editor here is the same configuration running on this page.</template>
      </p>
      <div v-if="ready" ref="host" class="sb-embed" :style="{ height: `${height}px` }"></div>
      <slot v-else />
    </div>
  </ClientOnly>
</template>

<style scoped>
.sb {
  margin: 16px 0 24px;
}
.sb-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.sb-title {
  font-weight: 600;
}
.sb-link {
  font-size: 13px;
  padding: 6px 12px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  text-decoration: none;
}
.sb-note {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--vp-c-text-2);
}
.sb-embed {
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  overflow: hidden;
}
</style>
