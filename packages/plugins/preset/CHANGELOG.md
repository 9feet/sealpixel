# @sealpixel/plugins

## 1.0.0-rc.26

### Patch Changes

- Updated dependencies
  - @sealpixel/plugin-crop@1.0.0-rc.26
  - @sealpixel/core@1.0.0-rc.26
  - @sealpixel/plugin-fill@1.0.0-rc.25
  - @sealpixel/plugin-annotate@1.0.0-rc.25
  - @sealpixel/plugin-assist@1.0.0-rc.25
  - @sealpixel/plugin-filter@1.0.0-rc.25
  - @sealpixel/plugin-finetune@1.0.0-rc.25
  - @sealpixel/plugin-frame@1.0.0-rc.25
  - @sealpixel/plugin-redact@1.0.0-rc.25
  - @sealpixel/plugin-resize@1.0.0-rc.25
  - @sealpixel/plugin-sticker@1.0.0-rc.25
  - @sealpixel/plugin-watermark@1.0.0-rc.25

## 1.0.0-rc.25

### Patch Changes

- Every package now has npm keywords. The READMEs of `@sealpixel/core`, `@sealpixel/element`, `@sealpixel/astro`, `@sealpixel/vue`, `@sealpixel/svelte`, `@sealpixel/plugin-sdk` and `@sealpixel/plugin-testing` now show the install command, a short example and a link to the documentation. No API changes.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.25
  - @sealpixel/plugin-annotate@1.0.0-rc.25
  - @sealpixel/plugin-assist@1.0.0-rc.25
  - @sealpixel/plugin-crop@1.0.0-rc.25
  - @sealpixel/plugin-fill@1.0.0-rc.25
  - @sealpixel/plugin-filter@1.0.0-rc.25
  - @sealpixel/plugin-finetune@1.0.0-rc.25
  - @sealpixel/plugin-frame@1.0.0-rc.25
  - @sealpixel/plugin-redact@1.0.0-rc.25
  - @sealpixel/plugin-resize@1.0.0-rc.25
  - @sealpixel/plugin-sticker@1.0.0-rc.25
  - @sealpixel/plugin-watermark@1.0.0-rc.25

## 1.0.0-rc.22

### Major Changes

- Breaking: remove `createAnnotatePlugin`, `createStickerPlugin` and `createWatermarkPlugin`. `@sealpixel/plugins` re-exports every plugin, so it loses them too. Use `configure` instead: `annotatePlugin.configure({ fonts })`, `stickerPlugin.configure({ library })` and `watermarkPlugin.configure({ assets })`. The plugins now use the shared schema helpers of `@sealpixel/plugin-sdk`. Their schemas and error messages do not change.

### Patch Changes

- The peer dependency on `@sealpixel/core` is now a caret range, for example `^1.0.0-rc.22`. Before, it was the exact version of the release. A host with a newer `@sealpixel/core` got a peer dependency conflict. `@sealpixel/plugin-testing` now also depends on `@sealpixel/core`, `@sealpixel/plugins` and `@sealpixel/wasm` with a caret range. This lets a plugin project share one copy of `@sealpixel/core` with the test helpers.
- Updated dependencies
  - @sealpixel/plugin-annotate@1.0.0-rc.22
  - @sealpixel/plugin-redact@1.0.0-rc.22
  - @sealpixel/core@1.0.0-rc.22
  - @sealpixel/plugin-assist@1.0.0-rc.22
  - @sealpixel/plugin-crop@1.0.0-rc.22
  - @sealpixel/plugin-filter@1.0.0-rc.22
  - @sealpixel/plugin-frame@1.0.0-rc.22
  - @sealpixel/plugin-fill@1.0.0-rc.22
  - @sealpixel/plugin-finetune@1.0.0-rc.22
  - @sealpixel/plugin-resize@1.0.0-rc.22
  - @sealpixel/plugin-sticker@1.0.0-rc.22
  - @sealpixel/plugin-watermark@1.0.0-rc.22

## 1.0.0-rc.21

### Patch Changes

- @sealpixel/core@1.0.0-rc.21
  - @sealpixel/plugin-annotate@1.0.0-rc.21
  - @sealpixel/plugin-assist@1.0.0-rc.21
  - @sealpixel/plugin-crop@1.0.0-rc.21
  - @sealpixel/plugin-fill@1.0.0-rc.21
  - @sealpixel/plugin-filter@1.0.0-rc.21
  - @sealpixel/plugin-finetune@1.0.0-rc.21
  - @sealpixel/plugin-frame@1.0.0-rc.21
  - @sealpixel/plugin-redact@1.0.0-rc.21
  - @sealpixel/plugin-resize@1.0.0-rc.21
  - @sealpixel/plugin-sticker@1.0.0-rc.21
  - @sealpixel/plugin-watermark@1.0.0-rc.21

## 1.0.0-rc.20

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.20
  - @sealpixel/plugin-annotate@1.0.0-rc.20
  - @sealpixel/plugin-assist@1.0.0-rc.20
  - @sealpixel/plugin-crop@1.0.0-rc.20
  - @sealpixel/plugin-fill@1.0.0-rc.20
  - @sealpixel/plugin-filter@1.0.0-rc.20
  - @sealpixel/plugin-finetune@1.0.0-rc.20
  - @sealpixel/plugin-frame@1.0.0-rc.20
  - @sealpixel/plugin-redact@1.0.0-rc.20
  - @sealpixel/plugin-resize@1.0.0-rc.20
  - @sealpixel/plugin-sticker@1.0.0-rc.20
  - @sealpixel/plugin-watermark@1.0.0-rc.20

## 1.0.0-rc.19

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.19
  - @sealpixel/plugin-annotate@1.0.0-rc.19
  - @sealpixel/plugin-assist@1.0.0-rc.19
  - @sealpixel/plugin-crop@1.0.0-rc.19
  - @sealpixel/plugin-fill@1.0.0-rc.19
  - @sealpixel/plugin-filter@1.0.0-rc.19
  - @sealpixel/plugin-finetune@1.0.0-rc.19
  - @sealpixel/plugin-frame@1.0.0-rc.19
  - @sealpixel/plugin-redact@1.0.0-rc.19
  - @sealpixel/plugin-resize@1.0.0-rc.19
  - @sealpixel/plugin-sticker@1.0.0-rc.19
  - @sealpixel/plugin-watermark@1.0.0-rc.19

## 1.0.0-rc.18

### Patch Changes

- Updated dependencies
  - @sealpixel/plugin-crop@1.0.0-rc.18
  - @sealpixel/plugin-fill@1.0.0-rc.15

## 1.0.0-rc.15

### Patch Changes

- Source maps now carry the sources inline (`sourcesContent`), and the packages ship no declaration maps. Before, both pointed to `src/` files that the packages do not ship, so debuggers and "Go to Definition" hit a missing file.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.15
  - @sealpixel/plugin-annotate@1.0.0-rc.15
  - @sealpixel/plugin-assist@1.0.0-rc.15
  - @sealpixel/plugin-crop@1.0.0-rc.15
  - @sealpixel/plugin-fill@1.0.0-rc.15
  - @sealpixel/plugin-filter@1.0.0-rc.15
  - @sealpixel/plugin-finetune@1.0.0-rc.15
  - @sealpixel/plugin-frame@1.0.0-rc.15
  - @sealpixel/plugin-redact@1.0.0-rc.15
  - @sealpixel/plugin-resize@1.0.0-rc.15
  - @sealpixel/plugin-sticker@1.0.0-rc.15
  - @sealpixel/plugin-watermark@1.0.0-rc.15

## 1.0.0-rc.13

### Patch Changes

- Updated dependencies
  - @sealpixel/plugin-finetune@1.0.0-rc.13
  - @sealpixel/plugin-filter@1.0.0-rc.13
  - @sealpixel/core@1.0.0-rc.13
  - @sealpixel/plugin-crop@1.0.0-rc.13
  - @sealpixel/plugin-fill@1.0.0-rc.13
  - @sealpixel/plugin-annotate@1.0.0-rc.13
  - @sealpixel/plugin-assist@1.0.0-rc.13
  - @sealpixel/plugin-redact@1.0.0-rc.13
  - @sealpixel/plugin-frame@1.0.0-rc.13
  - @sealpixel/plugin-resize@1.0.0-rc.13
  - @sealpixel/plugin-sticker@1.0.0-rc.13
  - @sealpixel/plugin-watermark@1.0.0-rc.13

## 1.0.0-rc.12

### Patch Changes

- Updated dependencies
  - @sealpixel/plugin-annotate@1.0.0-rc.12
  - @sealpixel/plugin-assist@1.0.0-rc.12
  - @sealpixel/core@1.0.0-rc.12
  - @sealpixel/plugin-fill@1.0.0-rc.12
  - @sealpixel/plugin-finetune@1.0.0-rc.12
  - @sealpixel/plugin-redact@1.0.0-rc.12
  - @sealpixel/plugin-resize@1.0.0-rc.12
  - @sealpixel/plugin-watermark@1.0.0-rc.12
  - @sealpixel/plugin-crop@1.0.0-rc.12
  - @sealpixel/plugin-filter@1.0.0-rc.12
  - @sealpixel/plugin-frame@1.0.0-rc.12
  - @sealpixel/plugin-sticker@1.0.0-rc.12

## 1.0.0-rc.11

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.11
  - @sealpixel/plugin-annotate@1.0.0-rc.11
  - @sealpixel/plugin-assist@1.0.0-rc.11
  - @sealpixel/plugin-crop@1.0.0-rc.11
  - @sealpixel/plugin-fill@1.0.0-rc.11
  - @sealpixel/plugin-filter@1.0.0-rc.11
  - @sealpixel/plugin-finetune@1.0.0-rc.11
  - @sealpixel/plugin-frame@1.0.0-rc.11
  - @sealpixel/plugin-redact@1.0.0-rc.11
  - @sealpixel/plugin-resize@1.0.0-rc.11
  - @sealpixel/plugin-sticker@1.0.0-rc.11
  - @sealpixel/plugin-watermark@1.0.0-rc.11

## 1.0.0-rc.10

### Patch Changes

- Updated dependencies
  - @sealpixel/plugin-annotate@1.0.0-rc.10
  - @sealpixel/core@1.0.0-rc.10
  - @sealpixel/plugin-redact@1.0.0-rc.10
  - @sealpixel/plugin-assist@1.0.0-rc.10
  - @sealpixel/plugin-crop@1.0.0-rc.10
  - @sealpixel/plugin-fill@1.0.0-rc.10
  - @sealpixel/plugin-filter@1.0.0-rc.10
  - @sealpixel/plugin-finetune@1.0.0-rc.10
  - @sealpixel/plugin-frame@1.0.0-rc.10
  - @sealpixel/plugin-resize@1.0.0-rc.10
  - @sealpixel/plugin-sticker@1.0.0-rc.10
  - @sealpixel/plugin-watermark@1.0.0-rc.10

## 1.0.0-rc.9

### Patch Changes

- Updated dependencies
  - @sealpixel/plugin-assist@1.0.0-rc.9
  - @sealpixel/plugin-crop@1.0.0-rc.9
  - @sealpixel/plugin-fill@1.0.0-rc.7

## 1.0.0-rc.8

### Minor Changes

- Assisted redaction. A new `assist` plugin, published and supported like sticker and watermark but not in `defaultPlugins`: a host adds `assistPlugin` to `plugins` and installs a tool with a detector, `editor.tools = { assist: createAssistTool(detector) }`. It declares no operations and does no kernel work, so `createDefaultRenderer` ignores it when deciding whether the bundled worker applies — `[...defaultPlugins, assistPlugin]` still renders in the worker. The detector proposes regions on the unedited proxy; the person accepts or rejects them on the stage; an accepted proposal becomes an ordinary `redact.add` with the redact defaults, indistinguishable from a hand-drawn one. Suggestions never enter the edit log. Options: `run` (select, load or manual), `timeoutMs`, `classes`, `minScore`, `maxSuggestions`, `model` (with `inputSize`), `wasmPaths`, `padding`, `mode`, `amount`, `acceptAbove`, `badge`, `showScore`, `adjust`, `bulk`.
  
  `@sealpixel/plugin-assist/plates` is a licence-plate detector on onnxruntime-web, which is an optional peer dependency: the runtime is imported and the model fetched on the first detection, in a worker. The host serves the model and the runtime's `.wasm` files and pins the model by sha256. The SDK ships no weights.
  
  `UiTool` gains two optional members: `onSource(ctx)`, called once for every tool when a new source has loaded, and `badge(ctx)`, a count shown as a bubble on the toolbar button. `<sealpixel-toolbar>` gains a `badges` property and a `badge` part.

### Patch Changes

- Updated dependencies
  - @sealpixel/plugin-assist@1.0.0-rc.8

## 1.0.0-rc.7

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.7
  - @sealpixel/plugin-annotate@1.0.0-rc.7
  - @sealpixel/plugin-crop@1.0.0-rc.7
  - @sealpixel/plugin-fill@1.0.0-rc.7
  - @sealpixel/plugin-filter@1.0.0-rc.7
  - @sealpixel/plugin-finetune@1.0.0-rc.7
  - @sealpixel/plugin-frame@1.0.0-rc.7
  - @sealpixel/plugin-redact@1.0.0-rc.7
  - @sealpixel/plugin-resize@1.0.0-rc.7
  - @sealpixel/plugin-sticker@1.0.0-rc.7
  - @sealpixel/plugin-watermark@1.0.0-rc.7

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
  - @sealpixel/plugin-annotate@1.0.0-rc.2
  - @sealpixel/plugin-crop@1.0.0-rc.2
  - @sealpixel/plugin-fill@1.0.0-rc.2
  - @sealpixel/plugin-filter@1.0.0-rc.2
  - @sealpixel/plugin-finetune@1.0.0-rc.2
  - @sealpixel/plugin-frame@1.0.0-rc.2
  - @sealpixel/plugin-redact@1.0.0-rc.2
  - @sealpixel/plugin-resize@1.0.0-rc.2
  - @sealpixel/plugin-sticker@1.0.0-rc.2
  - @sealpixel/plugin-watermark@1.0.0-rc.2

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
  - @sealpixel/plugin-annotate@1.0.0-rc.1
  - @sealpixel/plugin-crop@1.0.0-rc.1
  - @sealpixel/plugin-fill@1.0.0-rc.1
  - @sealpixel/plugin-filter@1.0.0-rc.1
  - @sealpixel/plugin-finetune@1.0.0-rc.1
  - @sealpixel/plugin-frame@1.0.0-rc.1
  - @sealpixel/plugin-redact@1.0.0-rc.1
  - @sealpixel/plugin-resize@1.0.0-rc.1
  - @sealpixel/plugin-sticker@1.0.0-rc.1
  - @sealpixel/plugin-watermark@1.0.0-rc.1

## 1.0.0-rc.0

### Major Changes

- Sealpixel 1.0.0. One edit log, one Rust core compiled to WebAssembly, the same image in every browser and on Node, Deno, Bun and AWS Lambda, verified by hash. Ten first-party plugins with options, a plugin SDK with JavaScript and WebAssembly kernels, a themeable Web Components UI, wrappers for React, Vue, Svelte and Astro, and a server handler with S3 and job caching. Published under the Business Source License 1.1.

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.0
  - @sealpixel/plugin-crop@1.0.0-rc.0
  - @sealpixel/plugin-fill@1.0.0-rc.0
  - @sealpixel/plugin-finetune@1.0.0-rc.0
  - @sealpixel/plugin-filter@1.0.0-rc.0
  - @sealpixel/plugin-resize@1.0.0-rc.0
  - @sealpixel/plugin-redact@1.0.0-rc.0
  - @sealpixel/plugin-annotate@1.0.0-rc.0
  - @sealpixel/plugin-sticker@1.0.0-rc.0
  - @sealpixel/plugin-frame@1.0.0-rc.0
  - @sealpixel/plugin-watermark@1.0.0-rc.0
