# @sealpixel/element

## 1.0.0-rc.27

### Patch Changes

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.27
  - @sealpixel/core@1.0.0-rc.27
  - @sealpixel/ui@1.0.0-rc.27
  - @sealpixel/plugins@1.0.0-rc.26

## 1.0.0-rc.26

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.26
  - @sealpixel/wasm@1.0.0-rc.26
  - @sealpixel/core@1.0.0-rc.26
  - @sealpixel/plugins@1.0.0-rc.26

## 1.0.0-rc.25

### Patch Changes

- Every package now has npm keywords. The READMEs of `@sealpixel/core`, `@sealpixel/element`, `@sealpixel/astro`, `@sealpixel/vue`, `@sealpixel/svelte`, `@sealpixel/plugin-sdk` and `@sealpixel/plugin-testing` now show the install command, a short example and a link to the documentation. No API changes.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.25
  - @sealpixel/plugins@1.0.0-rc.25
  - @sealpixel/ui@1.0.0-rc.25
  - @sealpixel/wasm@1.0.0-rc.25

## 1.0.0-rc.24

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.24

## 1.0.0-rc.23

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.23
  - @sealpixel/wasm@1.0.0-rc.23
  - @sealpixel/plugins@1.0.0-rc.22
  - @sealpixel/ui@1.0.0-rc.23

## 1.0.0-rc.22

### Patch Changes

- Fix calls that could wait forever or show the wrong image.
  
  - `WorkerRenderer` rejects its pending calls with `KERNEL_FAILED` when the worker fires `error` or `messageerror`. Later calls fail at once. Calls after `dispose()` fail at once with `ABORTED`.
  - After a failed `load`, the session renders the preview of the previous image again. The load error stays in the state.
  - `dispose()` settles every pending `whenIdle`. After `dispose()`, `load`, `dispatch`, `renderPreview`, `export` and the other methods that need the renderer fail with `ABORTED`.
  - A preview that a shared renderer aborts on its own no longer leaves `previewPending` set. The session reports the error, and `whenIdle` resolves.
  - `load` checks the size of a `Blob` against `limits.maxClientBytes` before it reads the `Blob`.
  - The source id from a URL no longer contains the query or the fragment.
  - The preview cache of the renderer no longer keeps the output of an image that a later `load` replaced while an external kernel ran.
  - `@sealpixel/element`: the fallback renderer still moves pending calls to the inline renderer when the worker does not start.
- When the render worker fails after its first answer, later calls now fail at once with `KERNEL_FAILED`. Before, they waited for the failed worker and never settled. When the `Worker` constructor throws, `createDefaultRenderer` now warns in the console before it renders inline, as it does when the worker script does not load.
- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.22
  - @sealpixel/ui@1.0.0-rc.22
  - @sealpixel/core@1.0.0-rc.22
  - @sealpixel/plugins@1.0.0-rc.22

## 1.0.0-rc.21

### Patch Changes

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.21
  - @sealpixel/core@1.0.0-rc.21
  - @sealpixel/ui@1.0.0-rc.21
  - @sealpixel/plugins@1.0.0-rc.21

## 1.0.0-rc.20

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.20
  - @sealpixel/wasm@1.0.0-rc.20
  - @sealpixel/plugins@1.0.0-rc.20
  - @sealpixel/ui@1.0.0-rc.20

## 1.0.0-rc.19

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.19
  - @sealpixel/wasm@1.0.0-rc.19
  - @sealpixel/ui@1.0.0-rc.19
  - @sealpixel/plugins@1.0.0-rc.19

## 1.0.0-rc.18

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.18
  - @sealpixel/plugins@1.0.0-rc.18

## 1.0.0-rc.17

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.17

## 1.0.0-rc.16

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.16

## 1.0.0-rc.15

### Patch Changes

- Source maps now carry the sources inline (`sourcesContent`), and the packages ship no declaration maps. Before, both pointed to `src/` files that the packages do not ship, so debuggers and "Go to Definition" hit a missing file.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.15
  - @sealpixel/wasm@1.0.0-rc.15
  - @sealpixel/plugins@1.0.0-rc.15
  - @sealpixel/ui@1.0.0-rc.15

## 1.0.0-rc.13

### Minor Changes

- element: the bundled `<sealpixel-editor>` no longer renders on a server.
  
  - Breaking: the `server` property and the `server-endpoint` attribute are removed, and the re-exported session has no `server` option and no `requestServerRender()`. Above `limits.maxClientMegapixels` Export and Download stay disabled. Render the original outside the browser with `@sealpixel/render`.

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
  - @sealpixel/wasm@1.0.0-rc.13
  - @sealpixel/ui@1.0.0-rc.13
  - @sealpixel/plugins@1.0.0-rc.13

## 1.0.0-rc.12

### Patch Changes

- The package descriptions say what `import 'sealpixel'` and `import '@sealpixel/element'` install: the default first-party plugins. Sticker, watermark and assist are outside that set; set `plugins` to `allPlugins` to install all of them.
- element: a render worker that fails to load (a 404, a Content Security Policy, a failing import) no longer leaves the editor waiting forever. Until the worker has answered once, a worker error moves the pending calls to the inline renderer. After that, a worker error rejects the pending calls. A failure of the inline renderer reaches `sealpixel:error`.
- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.12
  - @sealpixel/core@1.0.0-rc.12
  - @sealpixel/wasm@1.0.0-rc.12
  - @sealpixel/plugins@1.0.0-rc.12

## 1.0.0-rc.11

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.11
  - @sealpixel/ui@1.0.0-rc.11
  - @sealpixel/wasm@1.0.0-rc.11
  - @sealpixel/plugins@1.0.0-rc.11

## 1.0.0-rc.10

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.10
  - @sealpixel/wasm@1.0.0-rc.10
  - @sealpixel/ui@1.0.0-rc.10
  - @sealpixel/plugins@1.0.0-rc.10

## 1.0.0-rc.9

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.9
  - @sealpixel/plugins@1.0.0-rc.9

## 1.0.0-rc.8

### Minor Changes

- Assisted redaction. A new `assist` plugin, published and supported like sticker and watermark but not in `defaultPlugins`: a host adds `assistPlugin` to `plugins` and installs a tool with a detector, `editor.tools = { assist: createAssistTool(detector) }`. It declares no operations and does no kernel work, so `createDefaultRenderer` ignores it when deciding whether the bundled worker applies — `[...defaultPlugins, assistPlugin]` still renders in the worker. The detector proposes regions on the unedited proxy; the person accepts or rejects them on the stage; an accepted proposal becomes an ordinary `redact.add` with the redact defaults, indistinguishable from a hand-drawn one. Suggestions never enter the edit log. Options: `run` (select, load or manual), `timeoutMs`, `classes`, `minScore`, `maxSuggestions`, `model` (with `inputSize`), `wasmPaths`, `padding`, `mode`, `amount`, `acceptAbove`, `badge`, `showScore`, `adjust`, `bulk`.
  
  `@sealpixel/plugin-assist/plates` is a licence-plate detector on onnxruntime-web, which is an optional peer dependency: the runtime is imported and the model fetched on the first detection, in a worker. The host serves the model and the runtime's `.wasm` files and pins the model by sha256. The SDK ships no weights.
  
  `UiTool` gains two optional members: `onSource(ctx)`, called once for every tool when a new source has loaded, and `badge(ctx)`, a count shown as a bubble on the toolbar button. `<sealpixel-toolbar>` gains a `badges` property and a `badge` part.

### Patch Changes

- Updated dependencies
  - @sealpixel/plugins@1.0.0-rc.8
  - @sealpixel/ui@1.0.0-rc.8

## 1.0.0-rc.7

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.7
  - @sealpixel/plugins@1.0.0-rc.7
  - @sealpixel/ui@1.0.0-rc.7

## 1.0.0-rc.5

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.5

## 1.0.0-rc.4

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.4

## 1.0.0-rc.3

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.3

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
  - @sealpixel/core@1.0.0-rc.2
  - @sealpixel/plugins@1.0.0-rc.2
  - @sealpixel/ui@1.0.0-rc.2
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
  - @sealpixel/core@1.0.0-rc.1
  - @sealpixel/plugins@1.0.0-rc.1
  - @sealpixel/ui@1.0.0-rc.1
  - @sealpixel/wasm@1.0.0-rc.1

## 1.0.0-rc.0

### Major Changes

- Sealpixel 1.0.0. One edit log, one Rust core compiled to WebAssembly, the same image in every browser and on Node, Deno, Bun and AWS Lambda, verified by hash. Ten first-party plugins with options, a plugin SDK with JavaScript and WebAssembly kernels, a themeable Web Components UI, wrappers for React, Vue, Svelte and Astro, and a server handler with S3 and job caching. Published under the Business Source License 1.1.

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.0
  - @sealpixel/wasm@1.0.0-rc.0
  - @sealpixel/plugins@1.0.0-rc.0
  - @sealpixel/ui@1.0.0-rc.0
