# @sealpixel/render

## 1.0.0-rc.27

### Patch Changes

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.27
  - @sealpixel/core@1.0.0-rc.27

## 1.0.0-rc.26

### Patch Changes

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.26
  - @sealpixel/core@1.0.0-rc.26

## 1.0.0-rc.25

### Patch Changes

- Every package now has npm keywords. The READMEs of `@sealpixel/core`, `@sealpixel/element`, `@sealpixel/astro`, `@sealpixel/vue`, `@sealpixel/svelte`, `@sealpixel/plugin-sdk` and `@sealpixel/plugin-testing` now show the install command, a short example and a link to the documentation. No API changes.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.25
  - @sealpixel/wasm@1.0.0-rc.25

## 1.0.0-rc.23

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.23
  - @sealpixel/wasm@1.0.0-rc.23

## 1.0.0-rc.22

### Minor Changes

- New limits for the assets of one request: `limits.maxAssets` (default 1000, the most assets a log can declare) and `limits.maxAssetBytes` (default 100e6, the sum of the bytes). A request above a limit fails with `TOO_LARGE` before the original is decoded. Before, the `assets` of `render()` and `verify()` had no limit. The assets of `createRenderer` do not count. The renderer now also empties the asset table of the core when a render ends, also when the render fails. Before, the bytes of a request stayed in the core until the next render.
  
  New option `limits.maxQueuedRenders`: the most renders that wait for the core, across every renderer of the process. A render above it fails at once with the new error code `BUSY` in `@sealpixel/core`. Send such a request again later, for example with HTTP 503 and a `Retry-After` header. The default is no limit, so existing hosts behave as before. The Memory page shows how to calculate a value.
  
  The `TOO_LARGE` message of `verify()` for a large manifest log now gives its size in UTF-8 bytes, the unit of `limits.maxLogBytes`. Before, it gave the number of characters.

### Patch Changes

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.22
  - @sealpixel/core@1.0.0-rc.22

## 1.0.0-rc.21

### Patch Changes

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.21
  - @sealpixel/core@1.0.0-rc.21

## 1.0.0-rc.20

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.20
  - @sealpixel/wasm@1.0.0-rc.20

## 1.0.0-rc.19

### Minor Changes

- The output keeps the ICC profile of the original, in every format change: JPEG `ICC_PROFILE` segments, PNG `iCCP`, WebP `ICCP`. Only a profile that describes RGB data and is at most 4 MiB is carried; a Gray or CMYK profile describes channels the decoder has already converted and is dropped, as is a larger one, never with an error. The pixels do not change, so a source with a profile renders the same pixels as before in a file whose bytes and `hash` now include the profile. A source without a profile renders byte for byte as before. Nothing else of the original's metadata reaches the output: EXIF is applied to the pixels and dropped, IPTC and XMP are dropped, and a C2PA manifest is removed, because it signs other pixels. The new docs page "Metadata: what survives a render" states this per row, with a test each in the core.
  
  - `@sealpixel/wasm`: `decode()` returns `icc` when the container carries a profile, and `encode()` takes it as a third argument.
  - `@sealpixel/core`: `render()` and the editor's export pass the profile of the decoded source to the encoder. Pixels passed as a buffer carry what the buffer's `icc` field holds, if any.
  - The native CLI's `render` does the same.
- A render can be verified later. `render({ manifest: true })` returns a render manifest: the hash and the size of the original, the edit log with its index, the compiled core plan when every stage ran in the core, the plugin versions, this renderer's identity and the hash of the rendered pixels. `renderer.verify({ manifest, original, output })` in `@sealpixel/render` renders the log on the original again and compares, check by check: the source, the log, the plugins, the pixels and, when given, the output file. The pixel hash covers the pixels before encoding, so a file that was tagged or signed after the render still verifies, and the report says whether the bytes are still identical. The native CLI writes the same manifest with `render --manifest` and reads it with `verify`, for every render whose stages ran in the core.
  
  - `@sealpixel/wasm`: `pixelHash(image)` and `identity()`, which names the build by its npm version and the sha256 of its binary.
  - The core crate's version now follows the npm packages, so `version()` and `coreVersion` report `1.0.0-rc.15` instead of `0.0.0`. `pnpm version-packages` keeps them in step and CI checks it.

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.19
  - @sealpixel/wasm@1.0.0-rc.19

## 1.0.0-rc.15

### Patch Changes

- `ExportResult.bytes`, `RenderResult.bytes`, `RenderOutput.bytes` and `encode()` are typed `Uint8Array<ArrayBuffer>`, which is what they already are at runtime. `new Blob([result.bytes])` now type-checks without a copy or a cast.
- Source maps now carry the sources inline (`sourcesContent`), and the packages ship no declaration maps. Before, both pointed to `src/` files that the packages do not ship, so debuggers and "Go to Definition" hit a missing file.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.15
  - @sealpixel/wasm@1.0.0-rc.15

## 1.0.0-rc.13

### Minor Changes

- These packages now declare `engines.node` `>=24`, the current Node LTS. Node 22 is in maintenance. The browser packages do not declare an engine.
- New package `@sealpixel/render`: the original's bytes and an edit log go in, the rendered file comes out. It uses the same WebAssembly core as the browser, on Node, Deno, Bun and AWS Lambda.
  
  - `createRenderer({ plugins, pluginOptions?, assets?, limits?, verifySourceHash?, wasm? })` builds the registry once and loads the core on the first render. `wasm: { module }` takes the path, the bytes or a compiled module of `sealpixel_core_bg.wasm` for a bundle.
  - `renderer.render({ original, editLog, upTo?, output?, assets?, embedEditLog?, signal? })` checks the byte limit, the megapixels from the header, the log size, the log, the source hash, the decoded size and the plugin options, in that order. Then it renders. It decodes the original once. It returns `{ bytes, stream(), hash, width, height, mimeType, timings }`.
  - Every failure is a `SealpixelError` with the existing codes. The package maps no HTTP status codes and does no routing, CORS, storage or idempotency.
  - The renderer loads no asset. `assets` is a list of `{ id, bytes }`, given to `createRenderer` for every render and to `render()` for one log. The assets of `render()` win. Bytes whose sha256 differs from their declaration are `SOURCE_MISMATCH`, and a missing asset is `MISSING_ASSET`. Both carry `details.assetId`. Each render starts with an empty asset table in the core and gets every passed asset before the pipeline runs. One render at a time per process decodes, renders and encodes.
  - `assetDeclarations(plugins, editLog?)` lists the assets a render can need, as `[{ id, sha256, url? }]`, with no I/O.
  - `estimateMemoryMB` is re-exported.

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.13
  - @sealpixel/wasm@1.0.0-rc.13
