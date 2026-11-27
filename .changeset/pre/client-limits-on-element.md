---
'@sealpixel/core': minor
'@sealpixel/ui': minor
'@sealpixel/vue': minor
'@sealpixel/svelte': minor
---

`<sealpixel-editor>` takes `limits` (`{ maxClientMegapixels, maxClientBytes }`, JSON in the attribute), and the Vue and Svelte wrappers take it as a prop. Before, the client limits were only reachable through `createEditorSession`, so an image above 16 megapixels was never resident in the element, and Export stayed disabled without a server.

The session's `limits.maxClientMegapixels` now reaches the renderer with every load. `Renderer.load` takes `RendererLoadOptions` as a third argument, the worker protocol carries it, and `RendererCore` uses its own `maxClientMegapixels` only when a load names none. Before, a `WorkerRenderer` kept the limit its worker was started with, so the session option changed the proxy strategy but not whether the full image stayed resident.
