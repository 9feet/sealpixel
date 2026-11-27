<script lang="ts">
import type { ExportResult } from '@sealpixel/core';
import { SealpixelEditor } from '@sealpixel/svelte';

let editLog = $state<unknown>({
  version: 1,
  source: { id: 'landscape', width: 120, height: 80 },
  plugins: { finetune: 1, filter: 1 },
  ops: [
    { type: 'finetune.set', id: 'shared-1', params: { contrast: 0.2, saturation: 0.3 } },
    { type: 'filter.set', id: 'shared-2', preset: 'warm', strength: 0.6 },
  ],
});
let processed = $state('Press Download: the file name carries the SHA-256 of the result.');
const onprocess = (r: ExportResult) => {
  processed = `exported ${r.width}x${r.height} sha256 ${r.hash}`;
};
</script>

<SealpixelEditor src="/landscape.png" theme="dark" bind:editLog {onprocess} />
<output data-testid="processed">{processed}</output>
