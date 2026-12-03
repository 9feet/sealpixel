# Vanilla

`@sealpixel/element` registers `<sealpixel-editor>` on import. It works in a page without a framework, and in every framework that can render a custom element and set properties on it; the bindings on the other pages are that, with the framework's idiom on top.

## Install

::: code-group

```sh [pnpm]
pnpm add @sealpixel/element
```

```sh [npm]
npm install @sealpixel/element
```

:::

No peer dependencies. `@sealpixel/core`, `@sealpixel/ui`, the plugins and the wasm come with the package. To import types from `@sealpixel/core`, as the starter does, add `@sealpixel/core` to your dependencies too. A strict package manager such as pnpm does not resolve a package that your `package.json` does not list.

## The starter

[`examples/starters/vanilla`](https://github.com/9feet/sealpixel/tree/main/examples/starters/vanilla), a Vite app. Open it on [StackBlitz](https://stackblitz.com/github/9feet/sealpixel/tree/main/examples/starters/vanilla?file=src%2Fmain.ts&terminal=dev). The script, quoted from the starter:

<<< @/../../examples/starters/vanilla/src/main.ts

Attributes carry plain data: `theme`, `locale`, `plugin-options` (JSON), `show-export`, `show-download`, `show-history`, `download-label`, `active-tool`. Everything else is a property: `src` (a `File`, `Blob`, `Uint8Array` or URL), `editLog`, `defaultEditLog`, `plugins`, `pluginOptions`, `renderer`, `assets`, `output`, `dictionary`, `tools`.

`defaultEditLog` is uncontrolled use: set it before `src`, and the editor owns the log from there; read it from `sealpixel:change` or `editor.getEditLog()` when you want to save. For controlled use, set `editLog` to what `sealpixel:change` gave you, every time.

The element keeps its session when it moves in the DOM: an append into another parent, a portal or a keyed reorder keeps the image, the edit history and the gestures. An element that stays out of the document releases its session. When it is connected again, it loads its `src` again with the edit log it had when it left.

## Build setup

Vite needs no configuration for the element. Another bundler has to resolve `new Worker(new URL('…', import.meta.url), { type: 'module' })` inside the package and emit `.wasm` files as assets; webpack 5, Parcel and esbuild with its worker plugin do. Without a bundler, serve the package's `dist/` as ES modules; the worker and the wasm are resolved relative to the module URL. If the worker script does not load (a 404, a Content Security Policy that blocks it, an import inside it that fails), the element renders inline on the main thread and warns in the console. If rendering inline fails too, the element fires `sealpixel:error`.

## Server-side rendering

The element is defined by a script, so the tag on a server-rendered page is inert until that script runs in the browser. Render the tag wherever you like; set the object properties from a module that runs on the client.

## Headless

`createEditorSession` from `@sealpixel/core` is the API underneath; [Getting started](../getting-started#headless) shows the calls. `@sealpixel/element` re-exports it with the plugins, so one import serves both the element and the headless session.

## Server rendering

Above the client limit the browser cannot export, see [Working copy](../../concepts/working-copy). Render the original on your server with `@sealpixel/render`: it takes the original and the edit log from `getEditLog()`. See [Render on your server](../../render/). Quoted from the [Node starter](https://github.com/9feet/sealpixel/tree/main/examples/starters/render-node), which renders the same log to the same hash as the browsers:

<<< @/../../examples/starters/render-node/src/render-once.mjs

## TypeScript

```ts
import type { SealpixelEditor } from '@sealpixel/element';
import type { ExportResult, SealpixelError, SourceDescriptor } from '@sealpixel/core';
```

`SealpixelEditor` is the element class; `document.querySelector('sealpixel-editor') as SealpixelEditor` gives typed properties and methods (`getSession`, `getEditLog`, `undo`, `redo`, `export`, `download`).
