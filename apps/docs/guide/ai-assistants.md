---
description: "Give an AI coding assistant the Sealpixel documentation, a prompt to copy for each framework, and the rules that assistants often get wrong."
---

# Use Sealpixel with an AI assistant

An AI coding assistant can add Sealpixel to your application. It writes better
code when it reads the documentation first. This page gives you the links to
hand over, a prompt to copy for each setup, and the rules that assistants often
get wrong.

## Give the assistant the documentation

| Link | What it holds | Use it when |
| --- | --- | --- |
| [`/llms.txt`](https://docs.sealpixel.dev/llms.txt) | The facts an integration needs and a link to every page | The assistant can follow links |
| [`/llms-full.txt`](https://docs.sealpixel.dev/llms-full.txt) | Every guide, concept, render and plugin page in one file, about 180 KB | The assistant reads one long file better than many links |
| `<page>.md` | One page as Markdown. Add `.md` to the URL of a page, or `index.md` to a URL that ends in `/` | You need one topic only |

Every page has a **Copy page as Markdown** button at the top. Paste the result
into the chat.

If your project has a file of rules for assistants, such as `AGENTS.md` or
`CLAUDE.md`, add these lines to it:

```md
## Sealpixel

Before you change code that uses `@sealpixel/*`, read
https://docs.sealpixel.dev/llms.txt and the pages it links for the task.
Do not guess an API. Each page is available as Markdown: add `.md` to its URL.
```

## Prompts to copy

Each prompt names the pages to read and the facts to keep. Replace the parts in
angle brackets.

### The element, without a framework

```text
Add the Sealpixel image editor to <page or component>.
Read https://docs.sealpixel.dev/guide/getting-started.md first.
- Install @sealpixel/element and import it once. It registers <sealpixel-editor>.
- Set editor.src as a property (a File, a Blob, a Uint8Array or a URL), not as an attribute.
- Listen to sealpixel:change. Store e.detail, the object { log, index }, as it is.
- To resume, set editor.defaultEditLog to the stored object, then set src
  to the same original.
- Check that the bundler emits .wasm files as assets and supports
  new Worker(new URL(..., import.meta.url)).
```

### React

```text
Add the Sealpixel image editor to <component> in this React app.
Read https://docs.sealpixel.dev/guide/frameworks/react.md first.
- Use SealpixelEditor from @sealpixel/react.
- For controlled use, hold { log, index } in state and pass it as editLog.
  Update the state from onChange with e.detail.
- The component runs in the browser only. In Next.js, put it in a
  'use client' component and load that with next/dynamic and ssr: false.
```

### Vue

```text
Add the Sealpixel image editor to <component> in this Vue 3 app.
Read https://docs.sealpixel.dev/guide/frameworks/vue.md first.
- Use SealpixelEditor from @sealpixel/vue with v-model:editLog.
  The model holds { log, index }.
- In vite.config, tell the Vue compiler that sealpixel-* tags are custom elements.
- The component runs in the browser only. In Nuxt, wrap it in <ClientOnly>.
```

### Svelte

```text
Add the Sealpixel image editor to <component> in this Svelte 5 app.
Read https://docs.sealpixel.dev/guide/frameworks/svelte.md first.
- Use SealpixelEditor from @sealpixel/svelte with bind:editLog.
  The state holds { log, index }.
- Events are callback props: onchange, onprocess, onerror, onload, onready.
- The component runs in the browser only. In SvelteKit, render it on the client.
```

### Astro

```text
Add the Sealpixel image editor to <page> in this Astro site.
Read https://docs.sealpixel.dev/guide/frameworks/astro.md first.
- Run npx astro add @sealpixel/astro. It adds the integration to astro.config.
- The .astro component takes plain data only: src as a URL, theme, locale, editLog.
- For a File as the source or a controlled log, use a framework island
  with client:only.
```

### Render on your server

```text
Render the stored Sealpixel edit log on the server in <route or job>.
Read https://docs.sealpixel.dev/render/index.md and
https://docs.sealpixel.dev/render/edit-in-the-browser.md first.
- Use createRenderer from @sealpixel/render once per process.
- Register the same plugins with the same pluginOptions as the editor.
- Call renderer.render({ original, editLog: log, upTo: index, output }).
  original is the file the editor loaded, byte for byte.
- Pass the bytes of every font and image the log uses as assets.
- Map the error codes to HTTP status codes yourself. The package does no
  routing, storage or CORS.
```

## Rules that assistants often get wrong

1. **`src` is a property.** `<sealpixel-editor src="photo.jpg">` in plain HTML
   loads nothing. Set `editor.src` in script. The framework components and the
   Astro component set it for you.
2. **Store `{ log, index }`, not the log alone.** After an undo, the log still
   holds the step that the user took back. `index` says where the edit stands.
   On the server, pass it as `upTo`.
3. **Render the original, byte for byte.** The log records the size and the
   sha256 of the file the editor loaded. A scaled or re-encoded copy fails with
   `SOURCE_MISMATCH`.
4. **Register the same plugins on both sides.** A plugin that only the editor
   has makes the render fail with `UNKNOWN_PLUGIN`. Different `pluginOptions`
   give different bytes.
5. **Regions are not in pixels.** A redact region and an annotate shape are in
   `image` space, 0..1 over the source after EXIF orientation. Sticker, frame
   and watermark positions are in `crop` space. See
   [Coordinate spaces](../concepts/coordinate-spaces).
6. **The editor runs in the browser only.** It registers a custom element and
   starts a Web Worker. Server-side rendering of the page must skip it.
7. **Sticker, watermark and assist are not in the default set.** Pass
   `allPlugins`, or your own list, to the editor and to the renderer.
8. **Do not invent operations.** The operation types and their fields are in the
   [Operations reference](../plugins/operations). The renderer rejects a log
   that does not match.

## Check the result

An assistant can write code that compiles and still renders the wrong image.
Check two things yourself:

- Export the same log in the browser and render it on the server. The two
  `hash` values must be equal. See [Verify a render](../render/verify).
- Draw a redact region on a test image and look at the server render. The
  region must cover the same place as in the editor.
