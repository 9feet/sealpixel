# Sealpixel

Sealpixel is an image editor for the web with one rendering core that runs everywhere. The core is written in Rust, compiled to WebAssembly, and executes the same edit log in the browser, on AWS Lambda, on Deno and on Bun. The edit log is the only state. The rendered image is derived from it, so a user can edit a lightweight working copy on a phone while a server renders the full-resolution original from the same log, and both sides verify the result by hash.

The editor is headless first with an optional themeable default UI built on Web Components, and ships official wrappers for React, Vue 3, Svelte 5 and Astro. Operations such as crop, finetune, filters, redaction, annotation, stickers, frames, watermarks and resize are plugins built on a public SDK, and third-party developers extend the editor with their own operations, kernels and tools without rebuilding the core. Any saved edit log reopens the original image at that state, on any device, without generation loss.

## Quickstart

Install the editor element. It works with every framework and without one. Use a bundler that handles `new Worker(new URL(..., import.meta.url))` and emits `.wasm` files as assets: Vite, webpack 5, Parcel or esbuild with a worker plugin.

```sh
npm install @sealpixel/element
```

```html
<input type="file" id="file" accept="image/*" />
<sealpixel-editor id="editor" theme="auto"></sealpixel-editor>
<script type="module">
  import '@sealpixel/element';

  const editor = document.getElementById('editor');
  document.getElementById('file').addEventListener('change', (e) => {
    editor.src = e.target.files[0];
  });
  // The edit log, { log, index }: store it to resume later or to render on a server.
  editor.addEventListener('sealpixel:change', (e) => {
    localStorage.setItem('edit-log', JSON.stringify(e.detail));
  });
</script>
```

Render the same edit log on the original, on your server. Register the same plugins as the editor. With the same output options, the bytes are the same as a browser export.

```sh
npm install @sealpixel/render @sealpixel/plugins
```

```ts
import { defaultPlugins } from '@sealpixel/plugins';
import { createRenderer } from '@sealpixel/render';

const renderer = createRenderer({ plugins: defaultPlugins });
const result = await renderer.render({
  original, // Uint8Array: the original file, byte for byte
  editLog: saved.log, // what the editor emitted
  upTo: saved.index,
  output: { format: 'image/jpeg', quality: 0.9 },
});
// result: { bytes, hash, width, height, mimeType }
```

## Packages

| Package | Use it for |
| --- | --- |
| `@sealpixel/element` | The editor as `<sealpixel-editor>`, for any page or framework |
| `sealpixel` | The same as `@sealpixel/element`, in one install |
| `@sealpixel/react`, `@sealpixel/vue`, `@sealpixel/svelte`, `@sealpixel/astro` | Framework components with typed props and events |
| `@sealpixel/render` | Render an edit log on the server: Node, Deno, Bun, AWS Lambda |
| `@sealpixel/core` | The headless editor session, for your own UI |
| `@sealpixel/plugins` | The first-party plugins: crop, finetune, filter, redact, annotate, fill, frame, resize, sticker, watermark, assist |
| `@sealpixel/plugin-assist` | Assisted redaction: a detector in the browser proposes regions, a person accepts or rejects each one |
| `@sealpixel/c2pa` | The C2PA manifest definition of a render, for c2patool or c2pa-rs |
| `@sealpixel/c2pa-sign` | Sign that definition into the file with your key |
| `@sealpixel/plugin-sdk`, `@sealpixel/create-plugin`, `@sealpixel/plugin-testing` | Write and test your own operations, kernels and tools |
| `@sealpixel/ui` | The default UI as Web Components. `@sealpixel/element` includes it |
| `@sealpixel/wasm` | The Rust core compiled to WebAssembly. The other packages load it |

Documentation: https://docs.sealpixel.dev. Runnable starters for each framework are in `examples/starters` and open on StackBlitz from the [getting started page](https://docs.sealpixel.dev/guide/getting-started).

## Licence

Sealpixel is **source available**, not open source: it is published under the Business Source License 1.1 (`LICENSE.md`). Production use is free for individuals and for organizations under EUR 1,000,000 of annual revenue, counted across the group. Above that, each developer who works on a codebase that includes Sealpixel needs a seat under the Developer Seat License (`LICENSE-COMMERCIAL.md`) — from 799 EUR per seat and year, plus applicable taxes; end users of what you build never need one. Each release becomes Apache 2.0 four years after publication.

Sealpixel is made by [nine feet UG (haftungsbeschränkt)](https://www.9feet.io) in Lübeck, Germany.

## Site, docs and demo

- `apps/docs`: the VitePress documentation at docs.sealpixel.dev.
- `apps/demo`: framework demos, parity and large-image flows at demo.sealpixel.dev.
- `examples/starters`: runnable starter projects per framework, opened on StackBlitz from the site and the docs.

## Credits

The surf photo in the demo and docs is by [Jeremy Bishop](https://unsplash.com/photos/be75c86b636f) on Unsplash, used under the Unsplash License.
