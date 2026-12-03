# Vue

`@sealpixel/vue` is a Vue 3 component around `<sealpixel-editor>`, with `v-model:editLog` for the log and the element's events as component events. Vue 3.4 and later.

## Install

::: code-group

```sh [pnpm]
pnpm add @sealpixel/vue
```

```sh [npm]
npm install @sealpixel/vue
```

:::

`vue` 3.4 or later is a peer dependency. Optionally, `app.use(Sealpixel)` registers `<SealpixelEditor>` globally. To import types from `@sealpixel/core`, as the starter does, add `@sealpixel/core` to your dependencies too. A strict package manager such as pnpm does not resolve a package that your `package.json` does not list.

## The starter

[`examples/starters/vue`](https://github.com/9feet/sealpixel/tree/main/examples/starters/vue), a Vite app. Open it on [StackBlitz](https://stackblitz.com/github/9feet/sealpixel/tree/main/examples/starters/vue?file=src%2FApp.vue&terminal=dev). The component, quoted from the starter:

<<< @/../../examples/starters/vue/src/App.vue

`v-model:editLog` is controlled use: the ref holds `{ log, index }`, the shape that `getEditLog()` returns, and the editor follows it. Without the model, pass `defaultEditLog` once and listen to `@change` when you want to save. `@process` gives the `ExportResult` of a Download.

## Build setup

The Vue compiler has to know that `sealpixel-*` tags are custom elements, or it warns about unknown components wherever the raw tag appears in a template:

<<< @/../../examples/starters/vue/vite.config.ts

That is all Vite needs. With another bundler, the worker URL and the `.wasm` asset have to survive, as [the overview](../frameworks#what-they-share) says.

## Server-side rendering

The component runs in the browser only. In Nuxt, wrap it in `<ClientOnly>` and add the `isCustomElement` rule to `vue.compilerOptions` in `nuxt.config`; the same rule as in the Vite config above. Rendering the tag on the server is harmless, but object props such as `editLog` only reach the element on the client.

## Headless

`useSealpixel` returns a session and its state as a shallow ref, disposed with the component scope:

<<< @/../../packages/vue/src/index.ts#headless

## Server rendering

Above the client limit the browser cannot export, see [Working copy](../../concepts/working-copy). Render the original on your server with `@sealpixel/render`: it takes the original and the edit log from `getEditLog()`. See [Render on your server](../../render/) and the [Node starter](https://github.com/9feet/sealpixel/tree/main/examples/starters/render-node). The renderer does not depend on Vue. In Nuxt it runs in a server route under `server/api/`.

## TypeScript

```ts
import type { EditLogState, SessionState } from '@sealpixel/vue';
import type { ExportResult, SealpixelError, SourceDescriptor } from '@sealpixel/core';
```

The component's emits are typed: `update:editLog` and `change` with `EditLogState`, `process` with `ExportResult`, `error` with `SealpixelError`, `load` with `SourceDescriptor`. The exposed `element` and the methods `getSession`, `getEditLog`, `undo`, `redo`, `export` and `download` are reachable through a template ref, and typed on the component instance:

```ts
import { SealpixelEditor } from '@sealpixel/vue';
import { useTemplateRef } from 'vue';

const editor = useTemplateRef<InstanceType<typeof SealpixelEditor>>('editor');
const saved = editor.value?.getEditLog();
```

With `show-export="auto"`, the default, the Export button appears only when you listen to `@process`.
