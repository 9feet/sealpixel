<script setup lang="ts">
import type { ExportResult } from '@sealpixel/core';
import { type EditLogState, SealpixelEditor } from '@sealpixel/vue';
import { ref } from 'vue';

// { log, index }: the shape that getEditLog() returns and v-model:editLog emits.
const editLog = ref<EditLogState>({
  log: {
    version: 1,
    source: { id: 'landscape', width: 120, height: 80 },
    plugins: { finetune: 1, filter: 1 },
    ops: [
      { type: 'finetune.set', id: 'shared-1', params: { contrast: 0.2, saturation: 0.3 } },
      { type: 'filter.set', id: 'shared-2', preset: 'warm', strength: 0.6 },
    ],
  },
  index: 2,
});
const processed = ref('Press Download: the file name carries the SHA-256 of the result.');
function onProcess(r: ExportResult) {
  processed.value = `exported ${r.width}x${r.height} sha256 ${r.hash}`;
}
</script>

<template>
  <SealpixelEditor src="/landscape.png" theme="dark" v-model:editLog="editLog" @process="onProcess" />
  <output data-testid="processed">{{ processed }}</output>
</template>
