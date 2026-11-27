---
'@sealpixel/render': minor
'@sealpixel/core': minor
---

New limits for the assets of one request: `limits.maxAssets` (default 1000, the most assets a log can declare) and `limits.maxAssetBytes` (default 100e6, the sum of the bytes). A request above a limit fails with `TOO_LARGE` before the original is decoded. Before, the `assets` of `render()` and `verify()` had no limit. The assets of `createRenderer` do not count. The renderer now also empties the asset table of the core when a render ends, also when the render fails. Before, the bytes of a request stayed in the core until the next render.

New option `limits.maxQueuedRenders`: the most renders that wait for the core, across every renderer of the process. A render above it fails at once with the new error code `BUSY` in `@sealpixel/core`. Send such a request again later, for example with HTTP 503 and a `Retry-After` header. The default is no limit, so existing hosts behave as before. The Memory page shows how to calculate a value.

The `TOO_LARGE` message of `verify()` for a large manifest log now gives its size in UTF-8 bytes, the unit of `limits.maxLogBytes`. Before, it gave the number of characters.
