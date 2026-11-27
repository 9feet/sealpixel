<script setup lang="ts">
import { SealpixelEditor } from '@sealpixel/vue';
import { ref } from 'vue';
import { fixtureFile, SHARED_LOG } from '../shared.js';

const src = ref<File | null>(null);
const log = ref<{ log: unknown; index: number } | undefined>(undefined);
const processed = ref('');
const setShared = () => {
  log.value = {
    log: {
      ...SHARED_LOG,
      source: (log.value?.log as { source: unknown })?.source ?? SHARED_LOG.source,
    },
    index: 2,
  };
};
</script>

<template>
  <div class="panel row" data-testid="host">
    <button type="button" @click="async () => (src = await fixtureFile())">Load fixture</button>
    <button type="button" data-action="host-set" :disabled="!log" @click="setShared">Set shared log from host</button>
    <button type="button" data-action="host-undo" :disabled="!log" @click="log && (log = { ...log, index: Math.max(0, log.index - 1) })">Host undo</button>
    <span data-testid="index">index {{ log?.index ?? '-' }} / {{ (log?.log as { ops?: unknown[] })?.ops?.length ?? '-' }}</span>
    <span data-testid="processed">{{ processed }}</span>
  </div>
  <SealpixelEditor class="editor" :src="src" v-model:editLog="log" :plugin-options="{ filter: { presets: ['grayscale', 'sepia', 'warm'] } }" @process="(r) => (processed = `exported ${r.width}x${r.height} ${r.hash.slice(0, 12)}`)" theme="dark" />
</template>
