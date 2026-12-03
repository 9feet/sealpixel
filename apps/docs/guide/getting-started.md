# Getting started

Install the drop-in element, or pick a framework binding.

::: code-group

```sh [pnpm]
pnpm add @sealpixel/element
```

```sh [npm]
npm install @sealpixel/element
```

:::

```html
<input type="file" id="file" accept="image/*" />
<sealpixel-editor id="editor" theme="auto"></sealpixel-editor>
<script type="module">
  import '@sealpixel/element';

  const editor = document.getElementById('editor');
  // src takes a File, a Blob, a Uint8Array or a URL string.
  document.getElementById('file').addEventListener('change', (e) => {
    editor.src = e.target.files[0];
  });
  // The edit log, { log, index }: store it to resume later.
  editor.addEventListener('sealpixel:change', (e) => {
    localStorage.setItem('edit-log', JSON.stringify(e.detail));
  });
  editor.addEventListener('sealpixel:process', (e) => console.log(e.detail.hash));
</script>
```

## Run it on StackBlitz

Each starter is a complete project in the repository under `examples/starters/`. They open in the browser with nothing installed.

- [Web Component](https://stackblitz.com/github/9feet/sealpixel/tree/main/examples/starters/vanilla?file=src%2Fmain.ts&terminal=dev)
- [React](https://stackblitz.com/github/9feet/sealpixel/tree/main/examples/starters/react?file=src%2FApp.tsx&terminal=dev)
- [Vue 3](https://stackblitz.com/github/9feet/sealpixel/tree/main/examples/starters/vue?file=src%2FApp.vue&terminal=dev)
- [Svelte 5](https://stackblitz.com/github/9feet/sealpixel/tree/main/examples/starters/svelte?file=src%2FApp.svelte&terminal=dev)
- [Astro](https://stackblitz.com/github/9feet/sealpixel/tree/main/examples/starters/astro?file=src%2Fpages%2Findex.astro&terminal=dev)
- [Node render](https://stackblitz.com/github/9feet/sealpixel/tree/main/examples/starters/render-node?file=src%2Frender-once.mjs&terminal=start)
- [Configuration](https://stackblitz.com/github/9feet/sealpixel/tree/main/examples/starters/configuration?file=src%2Fmain.ts&terminal=dev): one editor, three configurations, see [Configuration](./configuration)

Every browser starter downloads the same file name for the shared edit log, `landscape-<hash>.png`, and the Node starter prints the same hash: the parity claim in one click.

Your bundler must understand `new Worker(new URL(..., import.meta.url), { type: 'module' })` and emit `.wasm` files as assets. Vite, webpack 5, Parcel and esbuild with the worker plugin do. See [Frameworks](./frameworks) for React, Vue, Svelte and Astro.

## Headless

```ts
import { createEditorSession } from '@sealpixel/core';
import { defaultPlugins } from '@sealpixel/plugins';

const session = createEditorSession({ plugins: defaultPlugins });
await session.load(file);
session.dispatch({ type: 'finetune.set', id: crypto.randomUUID(), params: { brightness: 0.2 } });
const { bytes, hash } = await session.export({ output: { format: 'image/jpeg', quality: 0.9 } });
```

Everything the UI does goes through this API. `session.getEditLog()` returns the JSON you persist; `session.load(file, { editLog })` resumes it.

<LiveEditor />
