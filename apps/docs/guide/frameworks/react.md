# React

`@sealpixel/react` wraps `<sealpixel-editor>` with [`@lit/react`](https://github.com/lit/lit/tree/main/packages/react): a component whose props are the element's properties and whose `on…` props are its events. React 18 and 19.

## Install

::: code-group

```sh [pnpm]
pnpm add @sealpixel/react
```

```sh [npm]
npm install @sealpixel/react
```

:::

`react` 18 or 19 is a peer dependency. The wrapper does not import `react-dom`. `@sealpixel/element` and `@sealpixel/core` come with the package. To import types from `@sealpixel/core`, as the starter does, add `@sealpixel/core` to your dependencies too. A strict package manager such as pnpm does not resolve a package that your `package.json` does not list.

## The starter

[`examples/starters/react`](https://github.com/9feet/sealpixel/tree/main/examples/starters/react), a Vite app. Open it on [StackBlitz](https://stackblitz.com/github/9feet/sealpixel/tree/main/examples/starters/react?file=src%2FApp.tsx&terminal=dev). The component, quoted from the starter:

<<< @/../../examples/starters/react/src/App.tsx

`editLog` plus `onChange` is controlled use: the editor renders the log you hold, and every change hands you `{ log, index }` to hold next. Store that object as it is — it is what `editLog` takes back. For uncontrolled use, pass `defaultEditLog` once instead and read the log from `onChange` when you want to save it.

`onProcess` fires when the user presses Download; the detail is an `ExportResult` with the bytes, the dimensions and the SHA-256 of the render.

## Build setup

Vite needs nothing beyond the React plugin:

<<< @/../../examples/starters/react/vite.config.ts

Any bundler that handles `new Worker(new URL(…, import.meta.url), { type: 'module' })` and emits `.wasm` as an asset works; webpack 5 does both out of the box.

## Server-side rendering

The component runs in the browser only: it registers a custom element and starts a Web Worker. In Next.js, put it in a client component (`'use client'` at the top of the file) and, where the page itself renders on the server, load that component with `next/dynamic` and `ssr: false`. Remix and React Router apps use the same pattern with `React.lazy` inside a client-only boundary. Rendering the tag on the server is harmless — it is just an unknown element until the script runs — but the props that are objects, like `editLog`, only reach the element on the client.

## Headless

`useSealpixelSession` gives one session per component instance, its state through `useSyncExternalStore`, disposed on unmount. Under `StrictMode` React runs the cleanup once in development; the hook then replaces the disposed session, so list `session` in the dependencies of effects that use it. Everything the UI does goes through that session; see [Getting started](../getting-started#headless) for the calls.

<<< @/../../packages/react/src/index.ts#headless

## Server rendering

Above the client limit the browser cannot export, see [Working copy](../../concepts/working-copy). Render the original on your server with `@sealpixel/render`: it takes the original and the edit log from `getEditLog()`. See [Render on your server](../../render/) and the [Node starter](https://github.com/9feet/sealpixel/tree/main/examples/starters/render-node). The renderer does not depend on React. In Next.js it runs in a route handler.

## TypeScript

```ts
import type { SealpixelEditorProps, SessionState } from '@sealpixel/react';
import type { ExportResult, SealpixelError, SourceDescriptor } from '@sealpixel/core';
```

The event props are typed: `onChange` gets `CustomEvent<{ log: unknown; index: number }>`, `onProcess` `CustomEvent<ExportResult>`, `onError` `CustomEvent<SealpixelError>`, `onLoad` `CustomEvent<SourceDescriptor>`, `onReady` `CustomEvent<void>`. `onReady` runs once for each session. The element creates its first session after React sets the props, so custom `plugins` do not cause a second session.
