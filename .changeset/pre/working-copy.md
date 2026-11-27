---
'@sealpixel/core': minor
'@sealpixel/wasm': minor
'@sealpixel/element': patch
'@sealpixel/ui': patch
'@sealpixel/plugin-assist': patch
'@sealpixel/plugin-redact': patch
---

"Working copy" replaces "proxy" as the name of the downscaled image that the editor previews on. There are no aliases and no deprecated names.

- Breaking: the session option `proxy.maxSide` is now `workingCopy.maxSide`.
- Breaking: the renderer option `proxyMaxSide` (`InlineRenderer`, `RendererCore`, `startSealpixelWorker`) is now `workingCopyMaxSide`.
- Breaking: `Renderer.loadProxy` and `loadProxyEncoded` are now `loadWorkingCopy` and `loadWorkingCopyEncoded`. The worker protocol messages have the same new names.
- Breaking: `LoadedSource.proxy` is now `LoadedSource.workingCopy`, and the render and geometry target `'proxy'` is now `'workingCopy'`.
- Breaking: the render plan field `proxyScale` is now `bufferScale`. It is the ratio of the buffer to the logical source, and it is 1 for a render of the original. A plan with `proxyScale` is rejected as an unknown field. Rendered output does not change.
- Breaking: the WebAssembly export `resizeProxy` is now `resizeWorkingCopy`.
- Element, UI and plugin package descriptions and comments use the new term.
