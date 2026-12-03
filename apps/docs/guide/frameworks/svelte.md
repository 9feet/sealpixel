# Svelte

`@sealpixel/svelte` is a Svelte 5 component around `<sealpixel-editor>`, runes-based, with `bind:editLog` for the log and the element's events as callback props.

## Install

::: code-group

```sh [pnpm]
pnpm add @sealpixel/svelte
```

```sh [npm]
npm install @sealpixel/svelte
```

:::

`svelte` 5 is a peer dependency. To import types from `@sealpixel/core`, as the starter does, add `@sealpixel/core` to your dependencies too. A strict package manager such as pnpm does not resolve a package that your `package.json` does not list.

## The starter

[`examples/starters/svelte`](https://github.com/9feet/sealpixel/tree/main/examples/starters/svelte), a Vite app. Open it on [StackBlitz](https://stackblitz.com/github/9feet/sealpixel/tree/main/examples/starters/svelte?file=src%2FApp.svelte&terminal=dev). The component, quoted from the starter:

<<< @/../../examples/starters/svelte/src/App.svelte

`bind:editLog` is controlled use: the state holds `{ log, index }` after the first change and the editor follows it. The editor follows the state from the first value that your component supplies. A log that the editor emitted does not count. Without the binding, the editor owns its log. Pass `defaultEditLog` once and use `onchange` when you want to save. A new `src` then loads without the log of the previous image. `onprocess` gets the `ExportResult` of a Download.

## Build setup

Vite with the Svelte plugin and `vitePreprocess` for TypeScript in components; nothing Sealpixel-specific:

<<< @/../../examples/starters/svelte/vite.config.ts

<<< @/../../examples/starters/svelte/svelte.config.js

## Server-side rendering

The component runs in the browser only. In SvelteKit, render it inside `{#if browser}` from `$app/environment`, or import the component in `onMount`; a `+page.ts` with `export const ssr = false` takes the whole page out of server rendering instead. Rendering the tag on the server is harmless, but object props such as `editLog` only reach the element on the client.

## Headless

`createSealpixelStore` returns the session and a store-contract `subscribe`, so `$store` auto-subscription and `fromStore` both work; call `dispose` in `onDestroy`:

<<< @/../../packages/svelte/src/store.ts#headless

## Server rendering

Above the client limit the browser cannot export, see [Working copy](../../concepts/working-copy). Render the original on your server with `@sealpixel/render`: it takes the original and the edit log from `getEditLog()`. See [Render on your server](../../render/) and the [Node starter](https://github.com/9feet/sealpixel/tree/main/examples/starters/render-node). The renderer does not depend on Svelte. In SvelteKit it runs in a `+server.ts`.

## TypeScript

```ts
import type { SessionState } from '@sealpixel/core';
import type { ExportResult, SealpixelError, SourceDescriptor } from '@sealpixel/core';
```

The callback props are typed on the component: `onchange(state: { log, index })`, `onprocess(result: ExportResult)`, `onerror(error: SealpixelError)`, `onload(descriptor: SourceDescriptor)`, `onready()`. `onready` runs once for each session. The element creates its first session after Svelte sets the props, so custom `plugins` do not cause a second session. The component exports `getSession`, `getEditLog`, `undo`, `redo`, `export` and `download` for use through `bind:this`.
