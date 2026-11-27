---
'@sealpixel/core': patch
'@sealpixel/render': patch
'@sealpixel/wasm': patch
---

`ExportResult.bytes`, `RenderResult.bytes`, `RenderOutput.bytes` and `encode()` are typed `Uint8Array<ArrayBuffer>`, which is what they already are at runtime. `new Blob([result.bytes])` now type-checks without a copy or a cast.
