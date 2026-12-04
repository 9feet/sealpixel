# @sealpixel/plugin-redact

## 1.0.0-rc.25

### Patch Changes

- Every package now has npm keywords. The READMEs of `@sealpixel/core`, `@sealpixel/element`, `@sealpixel/astro`, `@sealpixel/vue`, `@sealpixel/svelte`, `@sealpixel/plugin-sdk` and `@sealpixel/plugin-testing` now show the install command, a short example and a link to the documentation. No API changes.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.25
  - @sealpixel/plugin-sdk@1.0.0-rc.25

## 1.0.0-rc.22

### Minor Changes

- Redact regions use the shared area model of `@sealpixel/plugin-sdk`. A region is a `rect`, an `ellipse` or a `path`. A `rect` and an `ellipse` take an optional `rotation` in radians, clockwise, about the centre of the rect. The plugin writes version 4. A log of an older version loads as it is.
  
  Breaking changes:
  
  - `RedactRegion` is now the `Area` type. Code that handles a region by `kind` must also handle `ellipse`, and a `rect` can carry `rotation`.
  - With `enforce`, the plugin checks a region by its `kind` only. A four-point path that forms a turned rectangle is a `path` now. With `shapes: ['rect']`, such a path is rejected. Write a turned rectangle as a `rect` with `rotation`, or add `'path'` to `shapes`.
  - The default of `shapes` is `['rect', 'ellipse', 'path']`. Before, it was `['rect', 'path']`.
  - `toPlan` leaves out a `rotation` of 0, so the plan of an existing log does not change.
- With `enforce` and `feather: false`, `configure` now rejects a `defaultFeather` above 0. Before, every new region with that default failed validation. With `feather: false`, `configure` no longer checks `defaultFeather` against `featherRange`, because `featherRange` then bounds nothing. The checks of `defaultAmount` and `defaultFeather` against their ranges now use a tolerance of 1e-9, as the operation checks do.
- redact: `mosaic` is now the default mode of a new region (was `pixelate`). `mosaic` takes its colours from around the region and never reads a pixel inside it. An accepted assist proposal with `mode: null` takes the redact default, so it becomes `mosaic` too. `pixelate` and `blur` stay in `modes` and stay selectable. To keep the old behavior, set `redact: { defaultMode: 'pixelate' }` in `pluginOptions`. Existing edit logs store the mode of every region, so they render as before.
  
  ui: the redact tool now starts a new region with `redact.defaultMode`. Before, it started with `pixelate` whenever `modes` offered it, whatever `defaultMode` said. A mode that the user picks in the panel still applies to the next regions.
- Add a soft edge to redact regions. `redact.add` and `redact.update` take `feather`, in source pixels from 0 to 512. The soft edge lies only outside the region: every pixel that the region touches gets the full effect, in every mode, and the effect fades along a smoothstep curve to nothing at the distance `feather`. A `feather` of 0, the default, renders as before and stays out of the plan.
  
  New options: `defaultFeather` (default 0), `featherRange` (default `{ min: 0, max: 512, step: 1 }`) and `feather` (default `true`). With `enforce`, a soft edge outside `featherRange` is rejected, and with `feather: false` every soft edge above 0 is rejected. The editor does not show a soft-edge control yet.

### Patch Changes

- The description of the `feather` option names the soft-edge slider of the redact panel.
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

### Minor Changes

- A selected redaction can be resized and turned after it is drawn: eight handles on its edges and corners, one below to turn it about its centre, with a snap at every quarter turn. A resized rectangle stays a `rect`; a turned one is written as a four-point `path`, which every renderer already understands, so the edit log, the server and the parity of the render are untouched. A freeform path resizes and turns through its points. The redact option `transform` (default on) offers the handles; it shapes the UI only.

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.10
  - @sealpixel/plugin-sdk@1.0.0-rc.10

## 1.0.0-rc.7

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.7
  - @sealpixel/plugin-sdk@1.0.0-rc.7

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
  - @sealpixel/plugin-sdk@1.0.0-rc.2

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
  - @sealpixel/plugin-sdk@1.0.0-rc.1

## 1.0.0-rc.0

### Major Changes

- Sealpixel 1.0.0. One edit log, one Rust core compiled to WebAssembly, the same image in every browser and on Node, Deno, Bun and AWS Lambda, verified by hash. Ten first-party plugins with options, a plugin SDK with JavaScript and WebAssembly kernels, a themeable Web Components UI, wrappers for React, Vue, Svelte and Astro, and a server handler with S3 and job caching. Published under the Business Source License 1.1.

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.0
  - @sealpixel/plugin-sdk@1.0.0-rc.0
