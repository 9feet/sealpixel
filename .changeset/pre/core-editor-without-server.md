---
'@sealpixel/core': minor
---

core: the editor session no longer talks to a server. Export and download always render in the browser.

- Breaking: the session option `server` is removed, together with `requestServerRender()` and the `via` option of `download()`. The types `ServerRenderOptions` and `ServerRenderResult` are no longer exported. `download()` now resolves to `{ filename, result: ExportResult }`.
- Breaking: the error codes `NOT_CONFIGURED` and `SERVER_ERROR` are removed from `SealpixelErrorCode`. Only the removed server features used them.
- Above `limits.maxClientMegapixels`, `export()` and `download()` fail with `NOT_RESIDENT`. Render the original outside the browser with `@sealpixel/render`, from the `{ log, index }` that `getEditLog()` returns.
