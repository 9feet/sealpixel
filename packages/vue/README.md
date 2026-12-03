# @sealpixel/vue

The Sealpixel image editor for Vue 3: `<SealpixelEditor>` with `v-model:editLog` for controlled use, the `change` event for uncontrolled use, and the `useSealpixel` composable for headless use.

```sh
npm install @sealpixel/vue @sealpixel/core
```

```vue
<script setup lang="ts">
import type { ExportResult } from '@sealpixel/core';
import { type EditLogState, SealpixelEditor } from '@sealpixel/vue';

// The edit log, { log, index }: store it to resume later or to render on a server.
function onChange(saved: EditLogState) {
  localStorage.setItem('edit-log', JSON.stringify(saved));
}
function onProcess(result: ExportResult) {
  console.log(result.hash);
}
</script>

<template>
  <SealpixelEditor src="/photo.jpg" theme="auto" @change="onChange" @process="onProcess" />
</template>
```

Documentation: https://docs.sealpixel.dev/guide/frameworks/vue
