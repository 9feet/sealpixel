---
'@sealpixel/core': minor
'@sealpixel/wasm': minor
---

core: every render has a bounded cost that follows from its plan, the same in the browser, on the server and in the CLI.

- Breaking: a render may do at most 32 passes' worth of work over its largest image (in logical pixels, never less than for a 4-megapixel image). Stages, redaction regions, shapes, stickers, watermark tiles and drawn glyphs are charged before they are drawn. A plan over the limit fails with `TOO_LARGE` (HTTP 413 from `@sealpixel/server`). Ordinary documents stay far below it and render byte for byte as before.
- Breaking: a stage whose output would exceed the core's pixel limit, such as a turned crop whose bounding box outgrows the source, fails with `TOO_LARGE` before the buffer is allocated.
- Breaking: a text shape or text watermark is at most 10,000 characters, or the plan is `INVALID_PLAN`.
- A redaction region's work now scales with the region instead of the image. Glyphs outside the image are no longer rasterised. A sticker asset is decoded once per stage, however many stickers use it.
- Resize and `resizeProxy` no longer keep a 32-byte-per-pixel working copy. Their WebAssembly memory drops from about 57 to about 5 bytes per pixel, and sources the server accepts by default (80 MP) no longer run out of wasm32 memory.
- `estimateMemoryMB` now returns the measured peak, 24 bytes per pixel plus 256 MB (was 16). See the updated memory sizing page.
