# @sealpixel/plugin-assist

## 1.0.0-rc.25

### Patch Changes

- Every package now has npm keywords. The READMEs of `@sealpixel/core`, `@sealpixel/element`, `@sealpixel/astro`, `@sealpixel/vue`, `@sealpixel/svelte`, `@sealpixel/plugin-sdk` and `@sealpixel/plugin-testing` now show the install command, a short example and a link to the documentation. No API changes.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.25
  - @sealpixel/plugin-sdk@1.0.0-rc.25

## 1.0.0-rc.22

### Minor Changes

- A `Detection` can carry an optional `polygon` and an optional `reason`. The assist tool shows the outline, uses the box around it as the rect, and names the label and the reason on the accept and reject handles. An accepted polygon becomes a `path` region that covers the polygon and `padding` around it, if `redact.shapes` includes `path`. Otherwise it becomes the padded rect. `toRedactAdd` also takes a `{ kind: 'path', points }` area. A rect argument still gives a rect region type. New helpers: `usablePolygon`, `padPolygon` and `polygonBounds`.

### Patch Changes

- Fix the lifecycle of the plate detector. When new options replace the detector worker, a detection that waits for the old worker now rejects with an `AbortError`. Before, it waited until its signal aborted. A worker that raises an `error` event is now replaced at the next detection. Before, later detections went to the broken worker. Callers that wait for the same model load no longer share the abort of the first caller. Each caller stops waiting with its own signal, and the fetch stops only when no caller waits. In inline mode, a change of options now releases the old onnxruntime session.
- The peer dependency on `@sealpixel/core` is now a caret range, for example `^1.0.0-rc.22`. Before, it was the exact version of the release. A host with a newer `@sealpixel/core` got a peer dependency conflict. `@sealpixel/plugin-testing` now also depends on `@sealpixel/core`, `@sealpixel/plugins` and `@sealpixel/wasm` with a caret range. This lets a plugin project share one copy of `@sealpixel/core` with the test helpers.
- Updated dependencies
  - @sealpixel/plugin-sdk@1.0.0-rc.22
  - @sealpixel/core@1.0.0-rc.22

## 1.0.0-rc.21

### Patch Changes

- @sealpixel/core@1.0.0-rc.21
  - @sealpixel/plugin-sdk@1.0.0-rc.21

## 1.0.0-rc.20

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.20
  - @sealpixel/plugin-sdk@1.0.0-rc.20

## 1.0.0-rc.19

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.19
  - @sealpixel/plugin-sdk@1.0.0-rc.19

## 1.0.0-rc.15

### Patch Changes

- Source maps now carry the sources inline (`sourcesContent`), and the packages ship no declaration maps. Before, both pointed to `src/` files that the packages do not ship, so debuggers and "Go to Definition" hit a missing file.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.15
  - @sealpixel/plugin-sdk@1.0.0-rc.15

## 1.0.0-rc.13

### Patch Changes

- "Working copy" replaces "proxy" as the name of the downscaled image that the editor previews on. There are no aliases and no deprecated names.
  
  - Breaking: the session option `proxy.maxSide` is now `workingCopy.maxSide`.
  - Breaking: the renderer option `proxyMaxSide` (`InlineRenderer`, `RendererCore`, `startSealpixelWorker`) is now `workingCopyMaxSide`.
  - Breaking: `Renderer.loadProxy` and `loadProxyEncoded` are now `loadWorkingCopy` and `loadWorkingCopyEncoded`. The worker protocol messages have the same new names.
  - Breaking: `LoadedSource.proxy` is now `LoadedSource.workingCopy`, and the render and geometry target `'proxy'` is now `'workingCopy'`.
  - Breaking: the render plan field `proxyScale` is now `bufferScale`. It is the ratio of the buffer to the logical source, and it is 1 for a render of the original. A plan with `proxyScale` is rejected as an unknown field. Rendered output does not change.
  - Breaking: the WebAssembly export `resizeProxy` is now `resizeWorkingCopy`.
  - Element, UI and plugin package descriptions and comments use the new term.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.13
  - @sealpixel/plugin-sdk@1.0.0-rc.13

## 1.0.0-rc.12

### Minor Changes

- redact: a `mosaic` mode that never reads the pixels it covers. Each cell takes its colour from the pixels around the region and a brightness variation from its grid position, and every pixel the region touches is covered in full. `pixelate` and `blur` compute their result from the covered pixels and stay unchanged. The redact plugin moves to version 2. Logs written by version 1 read unchanged.

### Patch Changes

- assist: the tool recovers from an abort, a timeout, a failed model load and a refused accept. Leaving the tool during a detection no longer leaves the panel in "loading" or "detecting": a later selection runs again. `timeoutMs` now also bounds loading the runtime and the model, and the plate detector passes the signal to the model fetch. A failed or abandoned model load is not cached: the next detection tries again. An accept that the redact options refuse dispatches nothing, keeps the proposal open and shows the reason in the panel (`assist.refused`, in every shipped locale).
- redact: a pixelated region never keeps its original pixels. A pixelate cell is now at least 2 rendered pixels, on the original and on a proxy, whatever the amount. A cell of one pixel was the pixel itself, so an amount of 1 or less left the region as it was. A corner cell that the image edge cuts to one pixel takes its mean from the two by two pixels that end there. Ops with a smaller amount still load and now render cells of 2 pixels. The options `redact.defaultAmount`, `redact.amountRange.min` and `assist.amount` now start at 2. With `enforce`, `shapes: ['rect']` now accepts a turned rectangle, which the turn handle writes as a four-point path. The redact plugin moves to version 3. Logs written by earlier versions read unchanged.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.12
  - @sealpixel/plugin-sdk@1.0.0-rc.12

## 1.0.0-rc.11

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.11
  - @sealpixel/plugin-sdk@1.0.0-rc.11

## 1.0.0-rc.10

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.10
  - @sealpixel/plugin-sdk@1.0.0-rc.10

## 1.0.0-rc.9

### Patch Changes

- The plate detector shrinks the proxy to the model's input itself, with an area-averaging resize in plain arithmetic, instead of `OffscreenCanvas.drawImage`. The browser's resampler differs between engines — WebKit placed the same plate a few thousandths off and scored it 0.78 instead of 0.79 — so a proposal, and with it an accepted redaction and the exported file, depended on the browser. Now the same proxy yields the same proposal everywhere. The worker no longer needs `OffscreenCanvas` or `createImageBitmap`.

## 1.0.0-rc.8

### Minor Changes

- Assisted redaction. A new `assist` plugin, published and supported like sticker and watermark but not in `defaultPlugins`: a host adds `assistPlugin` to `plugins` and installs a tool with a detector, `editor.tools = { assist: createAssistTool(detector) }`. It declares no operations and does no kernel work, so `createDefaultRenderer` ignores it when deciding whether the bundled worker applies — `[...defaultPlugins, assistPlugin]` still renders in the worker. The detector proposes regions on the unedited proxy; the person accepts or rejects them on the stage; an accepted proposal becomes an ordinary `redact.add` with the redact defaults, indistinguishable from a hand-drawn one. Suggestions never enter the edit log. Options: `run` (select, load or manual), `timeoutMs`, `classes`, `minScore`, `maxSuggestions`, `model` (with `inputSize`), `wasmPaths`, `padding`, `mode`, `amount`, `acceptAbove`, `badge`, `showScore`, `adjust`, `bulk`.
  
  `@sealpixel/plugin-assist/plates` is a licence-plate detector on onnxruntime-web, which is an optional peer dependency: the runtime is imported and the model fetched on the first detection, in a worker. The host serves the model and the runtime's `.wasm` files and pins the model by sha256. The SDK ships no weights.
  
  `UiTool` gains two optional members: `onSource(ctx)`, called once for every tool when a new source has loaded, and `badge(ctx)`, a count shown as a bubble on the toolbar button. `<sealpixel-toolbar>` gains a `badges` property and a `badge` part.
