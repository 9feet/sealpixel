# @sealpixel/wasm

## 1.0.0-rc.27

### Patch Changes

- Update the Rust dependencies `owned_ttf_parser` to 0.25.3 and `ab_glyph` to 0.2.33. crates.io yanked `owned_ttf_parser` 0.25.1, and 0.25.3 needs the newer `ab_glyph`.

## 1.0.0-rc.26

### Patch Changes

- Update the Rust dependencies `serde_json` to 1.0.157 and `p521` to 0.14.1. Both versions fix published advisories (RUSTSEC-2026-0649, RUSTSEC-2026-0650 and RUSTSEC-2026-0659 for `serde_json`, RUSTSEC-2026-0662 for `p521`). Update `ecdsa` to 0.17.1 and `serde` to 1.0.230, because crates.io yanked the versions in use.

## 1.0.0-rc.25

### Patch Changes

- Every package now has npm keywords. The READMEs of `@sealpixel/core`, `@sealpixel/element`, `@sealpixel/astro`, `@sealpixel/vue`, `@sealpixel/svelte`, `@sealpixel/plugin-sdk` and `@sealpixel/plugin-testing` now show the install command, a short example and a link to the documentation. No API changes.

## 1.0.0-rc.23

### Patch Changes

- The package now ships `THIRD_PARTY_LICENSES.txt`. It lists the third-party Rust crates compiled into the WebAssembly binary, with the full text of each licence. Before, the package shipped these crates without their licence notices.

## 1.0.0-rc.22

### Minor Changes

- The render plan takes two new redact region forms: a `rect` with `rotation`, and an `ellipse` with an optional `rotation`. The turn is in radians, clockwise, about the centre of the rect, and applies in pixels. The C2PA definition records a turned rect as its four turned corners and an ellipse as a 32-vertex polygon that encloses it. Plan validation checks an ellipse like a rect and rejects a rotation that is not finite. The generated plan types of `@sealpixel/core` include the new forms. Existing plans render to the same bytes.
- A redaction in the render plan takes `feather`, a soft edge outside the region in logical source pixels, from 0 to 512. The distance is an exact Euclidean distance transform in integer arithmetic, so the native and the WebAssembly builds give the same bytes. Mosaic still takes its colours from outside the soft edge. The work budget charges the larger box and the distance transform. The C2PA definition grows the recorded region by the soft edge and names it in the description and in the `dev.sealpixel.redact` parameters. A plan without `feather` renders to the same bytes as before. The generated plan types of `@sealpixel/core` include the field.

### Patch Changes

- The C2PA definition records a redact region that holds the centre of every pixel the redaction changed. A redaction gives the full effect to every pixel that the region touches, and such a pixel can reach past the outline. An unturned rect is rounded out to whole source pixels. A turned rect, an ellipse and a freeform path grow by one source pixel, and an ellipse or a path is recorded as the grown convex hull of its outline. The rendered pixels do not change. The C2PA definition of a log with a freeform path changes.
- A turned area accepts a `rotation` within -2π..2π, one full turn either way. This applies to a redact `rect` or `ellipse` and to an annotate `rect`, `ellipse` or `text`. The render core and `AreaSchema` reject a larger turn. The kernel takes the angle as a 32-bit float. With a larger turn, the kernel drew another angle than the recorded region, or skipped the region. `@sealpixel/plugin-sdk` exports `MAX_AREA_ROTATION` and `AreaRotationSchema`. The editor writes the turn of an annotation within -π..π.
- core: the work limit now charges a turned text by the layer that it is drawn on, and by the pixels that the layer covers when it is composited. Before, each turned text cost two full images, so a plan with about 16 short turned texts on a 4-megapixel image stopped with `TOO_LARGE`. Rendered output does not change.
- The soft edge of a redact region needs about 6 bytes per pixel of its box instead of about 34. The distance transform stores squared distances as 32-bit values in one buffer for both passes. The rendered bytes do not change. The render budget charges the mask of a region in whole pixels, as the renderer fills it.
- core: the render plan check now has upper bounds. A redaction region must lie in 0..1, a redaction amount must be at most 4096, a crop rect must lie in 0..1 and a resize target must be at most 65535 pixels per side. These are the ranges that the plugin schemas accept. A plan outside them is `INVALID_PLAN`. Before, some of these plans stopped the render with a panic or ran for a long time. Plans inside the ranges render as before.

## 1.0.0-rc.21

### Patch Changes

- The C2PA manifest definition writes every redact region as a polygon. A rectangle becomes its four corners. The definition never writes a `rectangle` shape with `width` and `height` again. The public Content Credentials Verify site refused the whole actions assertion when a shape had those two fields, so a signed file with a redaction showed no history there. The site reads vertices. c2patool and the current c2pa-rs read both forms. The ring runs clockwise on the image and starts at the top-left corner, which is also the `origin`. The percentages did not change. The hashes in `fixtures/c2pa-goldens.json` follow the new shape.

## 1.0.0-rc.20

### Minor Changes

- A C2PA manifest definition for every render. The new package `@sealpixel/c2pa` turns an edit log into the JSON that `c2patool --manifest` and the c2pa-rs `Builder` sign with the host's key: one `c2pa.actions` assertion in the vocabulary of the C2PA 2.2 specification, for the original the host attaches as `parentOf` (the Builder adds `c2pa.opened` for it), every action with a `digitalSourceType` (`humanEdits` unless the host says otherwise per stage kind) and the renderer as `softwareAgent`, the redacted regions as `changes` in percent of the output, through the crop and a cover resize and clipped to the frame. A placed sticker or image watermark is `c2pa.edited` with the asset's name, because `c2pa.placed` needs the asset's bytes as an ingredient, which only the signer holds. A stage from a plugin kernel outside the core is `c2pa.edited` with the plugin's name, so `allActionsIncluded` holds. Never `c2pa.redacted`, never `c2pa.watermarked`. Sealpixel does not sign and holds no key.
  
  - The mapping lives in the core, so the native CLI writes the same definition with `sealpixel render --c2pa <file>`, and the parity script checks both against the goldens and signs every one with `c2patool` and a test certificate.
  - `@sealpixel/wasm`: `manifestDefinition(planJson, inputJson)`.
  - `@sealpixel/core`: `compileCorePlan(log, registry, upTo)`, the core plan of a truth render or the kernels that run outside the core.

## 1.0.0-rc.19

### Minor Changes

- The output keeps the ICC profile of the original, in every format change: JPEG `ICC_PROFILE` segments, PNG `iCCP`, WebP `ICCP`. Only a profile that describes RGB data and is at most 4 MiB is carried; a Gray or CMYK profile describes channels the decoder has already converted and is dropped, as is a larger one, never with an error. The pixels do not change, so a source with a profile renders the same pixels as before in a file whose bytes and `hash` now include the profile. A source without a profile renders byte for byte as before. Nothing else of the original's metadata reaches the output: EXIF is applied to the pixels and dropped, IPTC and XMP are dropped, and a C2PA manifest is removed, because it signs other pixels. The new docs page "Metadata: what survives a render" states this per row, with a test each in the core.
  
  - `@sealpixel/wasm`: `decode()` returns `icc` when the container carries a profile, and `encode()` takes it as a third argument.
  - `@sealpixel/core`: `render()` and the editor's export pass the profile of the decoded source to the encoder. Pixels passed as a buffer carry what the buffer's `icc` field holds, if any.
  - The native CLI's `render` does the same.
- A render can be verified later. `render({ manifest: true })` returns a render manifest: the hash and the size of the original, the edit log with its index, the compiled core plan when every stage ran in the core, the plugin versions, this renderer's identity and the hash of the rendered pixels. `renderer.verify({ manifest, original, output })` in `@sealpixel/render` renders the log on the original again and compares, check by check: the source, the log, the plugins, the pixels and, when given, the output file. The pixel hash covers the pixels before encoding, so a file that was tagged or signed after the render still verifies, and the report says whether the bytes are still identical. The native CLI writes the same manifest with `render --manifest` and reads it with `verify`, for every render whose stages ran in the core.
  
  - `@sealpixel/wasm`: `pixelHash(image)` and `identity()`, which names the build by its npm version and the sha256 of its binary.
  - The core crate's version now follows the npm packages, so `version()` and `coreVersion` report `1.0.0-rc.15` instead of `0.0.0`. `pnpm version-packages` keeps them in step and CI checks it.

## 1.0.0-rc.15

### Patch Changes

- `ExportResult.bytes`, `RenderResult.bytes`, `RenderOutput.bytes` and `encode()` are typed `Uint8Array<ArrayBuffer>`, which is what they already are at runtime. `new Blob([result.bytes])` now type-checks without a copy or a cast.
- Source maps now carry the sources inline (`sourcesContent`), and the packages ship no declaration maps. Before, both pointed to `src/` files that the packages do not ship, so debuggers and "Go to Definition" hit a missing file.

## 1.0.0-rc.13

### Minor Changes

- wasm: the renderer is about four times as fast. A 47 MP render with finetune, a filter, a rotated crop, a pixelated region and a text label takes 1.4 s instead of 5.8 s in Node on an Apple M2. Decode and encode are about 15% faster too.
  
  The browser, Node, Deno, Bun and the native core still write the same bytes for the same log. Some of those bytes change, so golden hashes change:
  
  - finetune, filter: the colour matrix, clarity and vignette run in fixed point instead of `f64`. Pixels can move by one level. A matrix coefficient or offset beyond ±32 is clamped to ±32; such a coefficient already saturates almost every pixel.
  - crop, fill: a turned or fractional crop samples in integer bilinear arithmetic, on positions rounded to 1/256 px. Pixels can move by one level. Axis-aligned crops by whole pixels and turns by multiples of 90° keep their exact bytes.
  - annotate: turned text is composited from a layer the size of its text block instead of the whole image. The bytes can differ in the last bit of a position, so a pixel on the edge of a glyph can move by one level.
  - The core is built with WebAssembly SIMD (`simd128`). It needs Chrome 91, Firefox 89 or Safari 16.4 or later; Node, Deno and Bun support it. Relaxed SIMD stays off.
  
  No option and no API changes.
- "Working copy" replaces "proxy" as the name of the downscaled image that the editor previews on. There are no aliases and no deprecated names.
  
  - Breaking: the session option `proxy.maxSide` is now `workingCopy.maxSide`.
  - Breaking: the renderer option `proxyMaxSide` (`InlineRenderer`, `RendererCore`, `startSealpixelWorker`) is now `workingCopyMaxSide`.
  - Breaking: `Renderer.loadProxy` and `loadProxyEncoded` are now `loadWorkingCopy` and `loadWorkingCopyEncoded`. The worker protocol messages have the same new names.
  - Breaking: `LoadedSource.proxy` is now `LoadedSource.workingCopy`, and the render and geometry target `'proxy'` is now `'workingCopy'`.
  - Breaking: the render plan field `proxyScale` is now `bufferScale`. It is the ratio of the buffer to the logical source, and it is 1 for a render of the original. A plan with `proxyScale` is rejected as an unknown field. Rendered output does not change.
  - Breaking: the WebAssembly export `resizeProxy` is now `resizeWorkingCopy`.
  - Element, UI and plugin package descriptions and comments use the new term.

## 1.0.0-rc.12

### Minor Changes

- core: every render has a bounded cost that follows from its plan, the same in the browser, on the server and in the CLI.
  
  - Breaking: a render may do at most 32 passes' worth of work over its largest image (in logical pixels, never less than for a 4-megapixel image). Stages, redaction regions, shapes, stickers, watermark tiles and drawn glyphs are charged before they are drawn. A plan over the limit fails with `TOO_LARGE` (HTTP 413 from `@sealpixel/server`). Ordinary documents stay far below it and render byte for byte as before.
  - Breaking: a stage whose output would exceed the core's pixel limit, such as a turned crop whose bounding box outgrows the source, fails with `TOO_LARGE` before the buffer is allocated.
  - Breaking: a text shape or text watermark is at most 10,000 characters, or the plan is `INVALID_PLAN`.
  - A redaction region's work now scales with the region instead of the image. Glyphs outside the image are no longer rasterised. A sticker asset is decoded once per stage, however many stickers use it.
  - Resize and `resizeProxy` no longer keep a 32-byte-per-pixel working copy. Their WebAssembly memory drops from about 57 to about 5 bytes per pixel, and sources the server accepts by default (80 MP) no longer run out of wasm32 memory.
  - `estimateMemoryMB` now returns the measured peak, 24 bytes per pixel plus 256 MB (was 16). See the updated memory sizing page.
- redact: a `mosaic` mode that never reads the pixels it covers. Each cell takes its colour from the pixels around the region and a brightness variation from its grid position, and every pixel the region touches is covered in full. `pixelate` and `blur` compute their result from the covered pixels and stay unchanged. The redact plugin moves to version 2. Logs written by version 1 read unchanged.

### Patch Changes

- core: a truth render with `upscale: true` now produces the resize target, also above the source size; only a proxy stays capped at its own size. A resize beyond the core's pixel limit is `TOO_LARGE` instead of a crash. Rotated stickers, watermarks and annotations take `sin` and `cos` from `libm`, so the native build draws the same pixels as the wasm build at every angle. A short arrow no longer draws its head behind its tail. `renderRgba` refuses a buffer that is not the plan's source at `proxyScale` with `SOURCE_MISMATCH`, for example an image whose EXIF orientation swapped its sides.
- redact: a pixelated region never keeps its original pixels. A pixelate cell is now at least 2 rendered pixels, on the original and on a proxy, whatever the amount. A cell of one pixel was the pixel itself, so an amount of 1 or less left the region as it was. A corner cell that the image edge cuts to one pixel takes its mean from the two by two pixels that end there. Ops with a smaller amount still load and now render cells of 2 pixels. The options `redact.defaultAmount`, `redact.amountRange.min` and `assist.amount` now start at 2. With `enforce`, `shapes: ['rect']` now accepts a turned rectangle, which the turn handle writes as a four-point path. The redact plugin moves to version 3. Logs written by earlier versions read unchanged.
- wasm: a render that stops inside the core no longer leaves the asset table locked. Before, every later `assetPut` and `assetClear` on the same instance threw until the process restarted.

## 1.0.0-rc.11

### Patch Changes

- The WASM binary is built with `png` 0.18, `zune-jpeg` 0.5 and `tiny-skia` 0.12. The PNG encoder keeps deflate level 6 and Paeth on every row, so every golden hash is unchanged: 44 goldens across Node, Deno, Bun and the browsers, and 125 cases against the native CLI. The binary grows by about 60 KB raw and 14 KB compressed.

## 1.0.0-rc.10

### Minor Changes

- A selected annotation can be resized and turned after it is drawn. A rect, an ellipse and a text carry an optional `rotation` in radians, clockwise about the rect centre; the kernel turns the shape and its text about that centre. A line and an arrow move by their ends; a freeform path scales and turns through its points. The annotate option `transform` (default on) offers the handles; with `enforce`, a turned shape is rejected when it is off.

## 1.0.0-rc.2

### Patch Changes

- Light theme accent contrast (@sealpixel/ui).

  The light theme shipped an accent of #d9481f on white, which is 4.29:1 and
  below the 4.5:1 that AA requires. It affected the primary Download button and
  every label drawn in the accent; the active tool label was worse at 4.35:1,
  because accent-soft warms the ground beneath it.

  The accent is now #c2410c (5.18:1) and accent-soft drops to 0.08 alpha, which
  brings the active label to 4.62:1 with the tint still visible. Anyone shipping
  the editor in light mode gets a conforming contrast ratio without changing
  anything on their side.

  Every package moves together because they are linked; only @sealpixel/ui
  changed.

## 1.0.0-rc.1

### Patch Changes

- Republish as 1.0.0-rc.1: the rc.0 packages are not installable.

  Their dependencies went to the registry carrying pnpm's `workspace:*`
  protocol, so `npm install` fails with EUNSUPPORTEDPROTOCOL. 19 of the 24 are
  affected, in `dependencies` or `peerDependencies`. The cause was publishing
  with `npm publish`, which writes the manifest verbatim, instead of
  `pnpm publish`, which resolves the protocol to the concrete version. A
  published version cannot be replaced and unpublishing would lock each name
  for 24 hours without freeing the number, so rc.0 is superseded and
  deprecated rather than removed.

## 1.0.0-rc.0

### Major Changes

- Sealpixel 1.0.0. One edit log, one Rust core compiled to WebAssembly, the same image in every browser and on Node, Deno, Bun and AWS Lambda, verified by hash. Ten first-party plugins with options, a plugin SDK with JavaScript and WebAssembly kernels, a themeable Web Components UI, wrappers for React, Vue, Svelte and Astro, and a server handler with S3 and job caching. Published under the Business Source License 1.1.
