# @sealpixel/svelte

The Sealpixel image editor for Svelte 5: `<SealpixelEditor>` with a bindable `editLog` for controlled use, `onchange` for uncontrolled use, and `createSealpixelStore` for headless use.

```sh
npm install @sealpixel/svelte @sealpixel/core
```

```svelte
<script lang="ts">
  import type { ExportResult } from '@sealpixel/core';
  import { SealpixelEditor } from '@sealpixel/svelte';

  // The edit log, { log, index }: store it to resume later or to render on a server.
  const onchange = (saved: { log: unknown; index: number }) =>
    localStorage.setItem('edit-log', JSON.stringify(saved));
  const onprocess = (result: ExportResult) => console.log(result.hash);
</script>

<SealpixelEditor src="/photo.jpg" theme="auto" {onchange} {onprocess} />
```

Documentation: https://docs.sealpixel.dev/guide/frameworks/svelte
