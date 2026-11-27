---
'@sealpixel/core': patch
'@sealpixel/element': patch
---

Fix calls that could wait forever or show the wrong image.

- `WorkerRenderer` rejects its pending calls with `KERNEL_FAILED` when the worker fires `error` or `messageerror`. Later calls fail at once. Calls after `dispose()` fail at once with `ABORTED`.
- After a failed `load`, the session renders the preview of the previous image again. The load error stays in the state.
- `dispose()` settles every pending `whenIdle`. After `dispose()`, `load`, `dispatch`, `renderPreview`, `export` and the other methods that need the renderer fail with `ABORTED`.
- A preview that a shared renderer aborts on its own no longer leaves `previewPending` set. The session reports the error, and `whenIdle` resolves.
- `load` checks the size of a `Blob` against `limits.maxClientBytes` before it reads the `Blob`.
- The source id from a URL no longer contains the query or the fragment.
- The preview cache of the renderer no longer keeps the output of an image that a later `load` replaced while an external kernel ran.
- `@sealpixel/element`: the fallback renderer still moves pending calls to the inline renderer when the worker does not start.
