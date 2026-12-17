# @sealpixel/core

## 1.0.0-rc.27

### Patch Changes

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.27

## 1.0.0-rc.26

### Minor Changes

- ui: a tool can declare keys. `hotkey` is a key that makes the tool the active one. The editor now runs `shortcuts`, the keys that act while the tool is active. `UiToolContext.leave()` goes back to the tool that was active before. The crop tool uses them: C makes it active and Enter leaves it. The keys work while the focus is inside the editor, outside a text field.
  
  A click with a pointer no longer leaves the focus on a button, the buttons of the toolbar included. The focus goes to the editor, so Enter after work with the pointer reaches the tool. A press with a pointer on a crop handle, a region or a shape now moves the focus into the editor too. Enter on a focused crop handle now also leaves the tool.
  
  core: `ToolDef` accepts `hotkey`.
- Redact, assist and annotate show the picture with the turn and the flip of the crop, and a change of tool no longer shows a wrong frame.
  
  - Fixed: after a crop with a rotation or a flip, redact, assist and annotate showed the image without them. The stage now turns the image before the crop, so the picture has the orientation of the result. The shapes stay in image space, and the edit log does not change.
  - A new rectangle, ellipse or text box is straight on screen: on a tilted picture it gets a `rotation`. The arrow keys move a shape along the screen axes.
  - New for a tool: `ctx.stage.axis` and `ctx.stage.vector(dx, dy)` give the turn of the stage. `ctx.stage.toImage` goes through the turn.
  - Fixed: when the crop tool closes, the result first showed at the top left corner of the image and moved from there. It now shows on top of the crop frame and moves from there.
  - Fixed: after a change of tool, the frame or the shapes of the new tool lay on the picture of the tool before until the render was there. The stage now keeps the overlay and the clip of the tool before for that time. That overlay takes no pointer and no key.
  - New in the session: `getPreviewTransform()` gives the transform that `setPreviewTransform` set. The editor uses it to see that two tools show the same view.

### Patch Changes

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.26

## 1.0.0-rc.25

### Patch Changes

- Every package now has npm keywords. The READMEs of `@sealpixel/core`, `@sealpixel/element`, `@sealpixel/astro`, `@sealpixel/vue`, `@sealpixel/svelte`, `@sealpixel/plugin-sdk` and `@sealpixel/plugin-testing` now show the install command, a short example and a link to the documentation. No API changes.
- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.25

## 1.0.0-rc.23

### Patch Changes

- The `INVALID_EDIT_LOG` error for an asset that a render cannot resolve no longer ends with a reference to a section of a document that is not public. The message is otherwise the same.
- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.23

## 1.0.0-rc.22

### Minor Changes

- New limits for the assets of one request: `limits.maxAssets` (default 1000, the most assets a log can declare) and `limits.maxAssetBytes` (default 100e6, the sum of the bytes). A request above a limit fails with `TOO_LARGE` before the original is decoded. Before, the `assets` of `render()` and `verify()` had no limit. The assets of `createRenderer` do not count. The renderer now also empties the asset table of the core when a render ends, also when the render fails. Before, the bytes of a request stayed in the core until the next render.
  
  New option `limits.maxQueuedRenders`: the most renders that wait for the core, across every renderer of the process. A render above it fails at once with the new error code `BUSY` in `@sealpixel/core`. Send such a request again later, for example with HTTP 503 and a `Retry-After` header. The default is no limit, so existing hosts behave as before. The Memory page shows how to calculate a value.
  
  The `TOO_LARGE` message of `verify()` for a large manifest log now gives its size in UTF-8 bytes, the unit of `limits.maxLogBytes`. Before, it gave the number of characters.

### Patch Changes

- The render plan takes two new redact region forms: a `rect` with `rotation`, and an `ellipse` with an optional `rotation`. The turn is in radians, clockwise, about the centre of the rect, and applies in pixels. The C2PA definition records a turned rect as its four turned corners and an ellipse as a 32-vertex polygon that encloses it. Plan validation checks an ellipse like a rect and rejects a rotation that is not finite. The generated plan types of `@sealpixel/core` include the new forms. Existing plans render to the same bytes.
- Fix calls that could wait forever or show the wrong image.
  
  - `WorkerRenderer` rejects its pending calls with `KERNEL_FAILED` when the worker fires `error` or `messageerror`. Later calls fail at once. Calls after `dispose()` fail at once with `ABORTED`.
  - After a failed `load`, the session renders the preview of the previous image again. The load error stays in the state.
  - `dispose()` settles every pending `whenIdle`. After `dispose()`, `load`, `dispatch`, `renderPreview`, `export` and the other methods that need the renderer fail with `ABORTED`.
  - A preview that a shared renderer aborts on its own no longer leaves `previewPending` set. The session reports the error, and `whenIdle` resolves.
  - `load` checks the size of a `Blob` against `limits.maxClientBytes` before it reads the `Blob`.
  - The source id from a URL no longer contains the query or the fragment.
  - The preview cache of the renderer no longer keeps the output of an image that a later `load` replaced while an external kernel ran.
  - `@sealpixel/element`: the fallback renderer still moves pending calls to the inline renderer when the worker does not start.
- A redaction in the render plan takes `feather`, a soft edge outside the region in logical source pixels, from 0 to 512. The distance is an exact Euclidean distance transform in integer arithmetic, so the native and the WebAssembly builds give the same bytes. Mosaic still takes its colours from outside the soft edge. The work budget charges the larger box and the distance transform. The C2PA definition grows the recorded region by the soft edge and names it in the description and in the `dev.sealpixel.redact` parameters. A plan without `feather` renders to the same bytes as before. The generated plan types of `@sealpixel/core` include the field.
- `session.dispatch` now checks an op with the same checks as the edit log parse. It rejects an unknown op type, an op that fails the plugin's op schema, and an op that the plugin's `validate` refuses. It throws a `SealpixelError` with the code that the parse gives for the same op: `UNKNOWN_PLUGIN`, `INVALID_EDIT_LOG` or `OPTION_VIOLATION`. Before, only `validate` ran, so the session accepted a log that the server then refused. The session stores the parsed op. An op without a non-empty string `id` now throws `INVALID_EDIT_LOG`. Before, the session accepted the first such op and dropped every later one without an error. A dispatch with an `id` that is already in the log stays a no-op. It now returns before any check, so a retry never throws because the state changed after the first dispatch.
- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.22

## 1.0.0-rc.21

### Patch Changes

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.21

## 1.0.0-rc.20

### Minor Changes

- A C2PA manifest definition for every render. The new package `@sealpixel/c2pa` turns an edit log into the JSON that `c2patool --manifest` and the c2pa-rs `Builder` sign with the host's key: one `c2pa.actions` assertion in the vocabulary of the C2PA 2.2 specification, for the original the host attaches as `parentOf` (the Builder adds `c2pa.opened` for it), every action with a `digitalSourceType` (`humanEdits` unless the host says otherwise per stage kind) and the renderer as `softwareAgent`, the redacted regions as `changes` in percent of the output, through the crop and a cover resize and clipped to the frame. A placed sticker or image watermark is `c2pa.edited` with the asset's name, because `c2pa.placed` needs the asset's bytes as an ingredient, which only the signer holds. A stage from a plugin kernel outside the core is `c2pa.edited` with the plugin's name, so `allActionsIncluded` holds. Never `c2pa.redacted`, never `c2pa.watermarked`. Sealpixel does not sign and holds no key.
  
  - The mapping lives in the core, so the native CLI writes the same definition with `sealpixel render --c2pa <file>`, and the parity script checks both against the goldens and signs every one with `c2patool` and a test certificate.
  - `@sealpixel/wasm`: `manifestDefinition(planJson, inputJson)`.
  - `@sealpixel/core`: `compileCorePlan(log, registry, upTo)`, the core plan of a truth render or the kernels that run outside the core.

### Patch Changes

- Updated dependencies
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
  - @sealpixel/wasm@1.0.0-rc.19

## 1.0.0-rc.15

### Patch Changes

- `ExportResult.bytes`, `RenderResult.bytes`, `RenderOutput.bytes` and `encode()` are typed `Uint8Array<ArrayBuffer>`, which is what they already are at runtime. `new Blob([result.bytes])` now type-checks without a copy or a cast.
- Source maps now carry the sources inline (`sourcesContent`), and the packages ship no declaration maps. Before, both pointed to `src/` files that the packages do not ship, so debuggers and "Go to Definition" hit a missing file.
- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.15

## 1.0.0-rc.13

### Minor Changes

- The default `maxClientBytes` is now 50 MB (was 20 MB).
- core: the session always builds the preview in the browser and never writes to storage.
  
  - Breaking: `proxy.strategy` is removed. The session decodes every original once in WebAssembly and downscales it itself, whatever its size. It no longer asks a server for a proxy. `proxy.maxSide` stays.
  - Breaking: `server.uploadOver` and `server.uploadEndpoint` are removed, and the session never uploads the original. `requestServerRender` and `download({ via: 'server' })` send the original inline, or the `source` reference passed to `requestServerRender`.
- core: the editor session no longer talks to a server. Export and download always render in the browser.
  
  - Breaking: the session option `server` is removed, together with `requestServerRender()` and the `via` option of `download()`. The types `ServerRenderOptions` and `ServerRenderResult` are no longer exported. `download()` now resolves to `{ filename, result: ExportResult }`.
  - Breaking: the error codes `NOT_CONFIGURED` and `SERVER_ERROR` are removed from `SealpixelErrorCode`. Only the removed server features used them.
  - Above `limits.maxClientMegapixels`, `export()` and `download()` fail with `NOT_RESIDENT`. Render the original outside the browser with `@sealpixel/render`, from the `{ log, index }` that `getEditLog()` returns.
- "Working copy" replaces "proxy" as the name of the downscaled image that the editor previews on. There are no aliases and no deprecated names.
  
  - Breaking: the session option `proxy.maxSide` is now `workingCopy.maxSide`.
  - Breaking: the renderer option `proxyMaxSide` (`InlineRenderer`, `RendererCore`, `startSealpixelWorker`) is now `workingCopyMaxSide`.
  - Breaking: `Renderer.loadProxy` and `loadProxyEncoded` are now `loadWorkingCopy` and `loadWorkingCopyEncoded`. The worker protocol messages have the same new names.
  - Breaking: `LoadedSource.proxy` is now `LoadedSource.workingCopy`, and the render and geometry target `'proxy'` is now `'workingCopy'`.
  - Breaking: the render plan field `proxyScale` is now `bufferScale`. It is the ratio of the buffer to the logical source, and it is 1 for a render of the original. A plan with `proxyScale` is rejected as an unknown field. Rendered output does not change.
  - Breaking: the WebAssembly export `resizeProxy` is now `resizeWorkingCopy`.
  - Element, UI and plugin package descriptions and comments use the new term.

### Patch Changes

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.13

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

- session: a failed `load()` leaves the session on the previous image. The renderer, the state and the bytes for server renders stay on that image, and a saved log is validated before the renderer switches where possible. When loads overlap, the last one wins and an earlier one rejects with `ABORTED`. `timeTravel()` ignores a non-finite index instead of setting the history index to `NaN`. `whenIdle()` resolves after a superseded `renderPreview()` with previews disabled. `parseEditLog` records the current plugin version after a migration, so a second parse migrates nothing.
- server: an `s3` destination follows the host configuration. `destination.bucket` must be the bucket given to `s3Destination` or one listed in its new `allowBuckets` option. `destination.key` needs the new `allowKeyPrefix` option and a key that starts with one of its prefixes and has no `..` segment. Anything else is the new error code `FORBIDDEN_DESTINATION` with status 403, before the replay lookup and before the write. Breaking: a request that named its own key, or a bucket other than the configured one, is now refused until the host allows it. A request that names neither is unchanged.
- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.12

## 1.0.0-rc.11

### Minor Changes

- `<sealpixel-editor>` takes `limits` (`{ maxClientMegapixels, maxClientBytes }`, JSON in the attribute), and the Vue and Svelte wrappers take it as a prop. Before, the client limits were only reachable through `createEditorSession`, so an image above 16 megapixels was never resident in the element, and Export stayed disabled without a server.
  
  The session's `limits.maxClientMegapixels` now reaches the renderer with every load. `Renderer.load` takes `RendererLoadOptions` as a third argument, the worker protocol carries it, and `RendererCore` uses its own `maxClientMegapixels` only when a load names none. Before, a `WorkerRenderer` kept the limit its worker was started with, so the session option changed the proxy strategy but not whether the full image stayed resident.

### Patch Changes

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.11

## 1.0.0-rc.10

### Minor Changes

- A selected annotation can be resized and turned after it is drawn. A rect, an ellipse and a text carry an optional `rotation` in radians, clockwise about the rect centre; the kernel turns the shape and its text about that centre. A line and an arrow move by their ends; a freeform path scales and turns through its points. The annotate option `transform` (default on) offers the handles; with `enforce`, a turned shape is rejected when it is off.

### Patch Changes

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.10

## 1.0.0-rc.7

### Minor Changes

- Put the original in the store when it is too large to send inside the request
  
  A request body has a ceiling that has nothing to do with the image. A Lambda
  Function URL refuses anything over 6 MB, and an inline source travels
  base64-encoded, a third larger again, so an original much past 4.4 MB never
  reached the renderer — neither for a render nor for the server proxy that a
  large image needs to preview at all.
  
  Past `server.uploadOver`, which defaults to 4 MB, the session now asks the
  endpoint for a presigned form, puts the file in the store itself, and names it
  in the request instead. The proxy and the render that follows it share one
  upload, and loading another image forgets it.
  
  Nothing needs configuring on the client. The endpoint needs the `/upload` route
  from `@sealpixel/server`, and its `s3Source` should be restricted to the prefix
  that route writes. An endpoint without the route answers 404 and the original
  goes inline after all, so an older server keeps working up to its own ceiling.
  
  `server.uploadEndpoint` overrides where the route lives. The default takes the
  render endpoint and swaps a trailing `/render` for `/upload`, or appends
  `/upload`. Set `uploadOver` to `Number.POSITIVE_INFINITY` to never upload, or 0
  to always. Passing `source` to `requestServerRender` still bypasses all of it.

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

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.2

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

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.1

## 1.0.0-rc.0

### Major Changes

- Sealpixel 1.0.0. One edit log, one Rust core compiled to WebAssembly, the same image in every browser and on Node, Deno, Bun and AWS Lambda, verified by hash. Ten first-party plugins with options, a plugin SDK with JavaScript and WebAssembly kernels, a themeable Web Components UI, wrappers for React, Vue, Svelte and Astro, and a server handler with S3 and job caching. Published under the Business Source License 1.1.

### Patch Changes

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.0
