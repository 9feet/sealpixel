---
'@sealpixel/render': minor
---

New package `@sealpixel/render`: the original's bytes and an edit log go in, the rendered file comes out. It uses the same WebAssembly core as the browser, on Node, Deno, Bun and AWS Lambda.

- `createRenderer({ plugins, pluginOptions?, assets?, limits?, verifySourceHash?, wasm? })` builds the registry once and loads the core on the first render. `wasm: { module }` takes the path, the bytes or a compiled module of `sealpixel_core_bg.wasm` for a bundle.
- `renderer.render({ original, editLog, upTo?, output?, assets?, embedEditLog?, signal? })` checks the byte limit, the megapixels from the header, the log size, the log, the source hash, the decoded size and the plugin options, in that order. Then it renders. It decodes the original once. It returns `{ bytes, stream(), hash, width, height, mimeType, timings }`.
- Every failure is a `SealpixelError` with the existing codes. The package maps no HTTP status codes and does no routing, CORS, storage or idempotency.
- The renderer loads no asset. `assets` is a list of `{ id, bytes }`, given to `createRenderer` for every render and to `render()` for one log. The assets of `render()` win. Bytes whose sha256 differs from their declaration are `SOURCE_MISMATCH`, and a missing asset is `MISSING_ASSET`. Both carry `details.assetId`. Each render starts with an empty asset table in the core and gets every passed asset before the pipeline runs. One render at a time per process decodes, renders and encodes.
- `assetDeclarations(plugins, editLog?)` lists the assets a render can need, as `[{ id, sha256, url? }]`, with no I/O.
- `estimateMemoryMB` is re-exported.
