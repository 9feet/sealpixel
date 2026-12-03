# @sealpixel/astro

The Sealpixel image editor for Astro: an integration that configures Vite for the WebAssembly core and the worker, and a `<SealpixelEditor />` component.

```sh
npx astro add @sealpixel/astro
```

```astro
---
import SealpixelEditor from '@sealpixel/astro/SealpixelEditor.astro';
---

<SealpixelEditor src="/photo.jpg" theme="auto" />
```

The component renders `<sealpixel-editor>`. Listen to its events (`sealpixel:change`, `sealpixel:process`) in a `<script>`. Inside an island, the React, Vue and Svelte packages work too.

Documentation: https://docs.sealpixel.dev/guide/frameworks/astro
