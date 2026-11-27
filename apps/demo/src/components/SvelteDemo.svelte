<script lang="ts">
import { SealpixelEditor } from '@sealpixel/svelte';
import { fixtureFile, SHARED_LOG } from '../shared.js';

let src: File | null = $state(null);
let log: { log: unknown; index: number } | undefined = $state(undefined);
let processed = $state('');
</script>

<div class="panel row" data-testid="host">
  <button type="button" onclick={async () => (src = await fixtureFile())}>Load fixture</button>
  <button type="button" data-action="host-set" disabled={!log} onclick={() => (log = { log: { ...SHARED_LOG, source: (log?.log as { source: unknown })?.source ?? SHARED_LOG.source }, index: 2 })}>Set shared log from host</button>
  <button type="button" data-action="host-undo" disabled={!log} onclick={() => log && (log = { ...log, index: Math.max(0, log.index - 1) })}>Host undo</button>
  <span data-testid="index">index {log?.index ?? '-'} / {(log?.log as { ops?: unknown[] })?.ops?.length ?? '-'}</span>
  <span data-testid="processed">{processed}</span>
</div>
<SealpixelEditor class="editor" {src} bind:editLog={log} pluginOptions={{ filter: { presets: ['grayscale', 'sepia', 'warm'] } }} onprocess={(r) => (processed = `exported ${r.width}x${r.height} ${r.hash.slice(0, 12)}`)} theme="dark" />
