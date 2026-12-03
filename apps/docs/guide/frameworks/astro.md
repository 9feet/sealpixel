# Astro

`@sealpixel/astro` is two things: an integration that sets the Vite options the wasm and the worker need, and a `.astro` component that renders `<sealpixel-editor>` with plain-data props as attributes. Astro 5 and later.

## Install

```sh
npx astro add @sealpixel/astro
```

That adds the package and the integration to `astro.config`. By hand, it is:

<<< @/../../examples/starters/astro/astro.config.mjs

The integration keeps the Sealpixel packages out of Vite's dependency pre-bundling, so `new URL(…, import.meta.url)` for the wasm and the worker keeps working, and sets `worker.format` to `es`. To import types from `@sealpixel/core`, as the starter does, add `@sealpixel/core` to your dependencies too. A strict package manager such as pnpm does not resolve a package that your `package.json` does not list.

## The starter

[`examples/starters/astro`](https://github.com/9feet/sealpixel/tree/main/examples/starters/astro). Open it on [StackBlitz](https://stackblitz.com/github/9feet/sealpixel/tree/main/examples/starters/astro?file=src%2Fpages%2Findex.astro&terminal=dev). The page, quoted from the starter:

<<< @/../../examples/starters/astro/src/pages/index.astro

The component takes what travels as attributes: `src` as a URL, `theme`, `locale`, `editLog` and `pluginOptions` (serialised to JSON), the `show…` switches and `downloadLabel`. Events are the element's, listened to from a `<script>` as above. Anything that is not plain data — a `File` as the source, a renderer, a custom plugin list, a controlled log — belongs in an island built with `@sealpixel/react`, `@sealpixel/vue` or `@sealpixel/svelte`, with the client directive of your choice.

## Server-side rendering

The `.astro` component is server-rendered by nature: it emits the tag and a client script that imports `@sealpixel/element`. Nothing else is needed; the editor comes alive when that script runs. With the `<ClientRouter />`, the script also hydrates the editors of every page that a client-side navigation brings in, on `astro:page-load`, and leaves editors it already hydrated alone. An island around a framework binding needs `client:only` for the framework, because the bindings are browser-only.

## Server rendering

Above the client limit the browser cannot export, see [Working copy](../../concepts/working-copy). Render the original on your server with `@sealpixel/render`: it takes the original and the edit log from `getEditLog()`. See [Render on your server](../../render/) and the [Node starter](https://github.com/9feet/sealpixel/tree/main/examples/starters/render-node). With an SSR adapter it runs in an Astro endpoint that you write.

## TypeScript

The component's props are typed in the `.astro` file. In the client script, the event details are the element's:

```ts
import type { ExportResult, SealpixelError, SourceDescriptor } from '@sealpixel/core';
```
