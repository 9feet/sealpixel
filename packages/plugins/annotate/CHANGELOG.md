# @sealpixel/plugin-annotate

## 1.0.0-rc.25

### Patch Changes

- Every package now has npm keywords. The READMEs of `@sealpixel/core`, `@sealpixel/element`, `@sealpixel/astro`, `@sealpixel/vue`, `@sealpixel/svelte`, `@sealpixel/plugin-sdk` and `@sealpixel/plugin-testing` now show the install command, a short example and a link to the documentation. No API changes.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.25
  - @sealpixel/plugin-sdk@1.0.0-rc.25

## 1.0.0-rc.22

### Minor Changes

- Breaking: remove `createAnnotatePlugin`, `createStickerPlugin` and `createWatermarkPlugin`. `@sealpixel/plugins` re-exports every plugin, so it loses them too. Use `configure` instead: `annotatePlugin.configure({ fonts })`, `stickerPlugin.configure({ library })` and `watermarkPlugin.configure({ assets })`. The plugins now use the shared schema helpers of `@sealpixel/plugin-sdk`. Their schemas and error messages do not change.

### Patch Changes

- The `rect` and `ellipse` shapes use the `Area` type of `@sealpixel/plugin-sdk`, and the kernel builds their filled area with the same core code as redact. The edit log format and the rendered pixels do not change.
- A turned area accepts a `rotation` within -2π..2π, one full turn either way. This applies to a redact `rect` or `ellipse` and to an annotate `rect`, `ellipse` or `text`. The render core and `AreaSchema` reject a larger turn. The kernel takes the angle as a 32-bit float. With a larger turn, the kernel drew another angle than the recorded region, or skipped the region. `@sealpixel/plugin-sdk` exports `MAX_AREA_ROTATION` and `AreaRotationSchema`. The editor writes the turn of an annotation within -π..π.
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

### Minor Changes

- wasm: the renderer is about four times as fast. A 47 MP render with finetune, a filter, a rotated crop, a pixelated region and a text label takes 1.4 s instead of 5.8 s in Node on an Apple M2. Decode and encode are about 15% faster too.
  
  The browser, Node, Deno, Bun and the native core still write the same bytes for the same log. Some of those bytes change, so golden hashes change:
  
  - finetune, filter: the colour matrix, clarity and vignette run in fixed point instead of `f64`. Pixels can move by one level. A matrix coefficient or offset beyond ±32 is clamped to ±32; such a coefficient already saturates almost every pixel.
  - crop, fill: a turned or fractional crop samples in integer bilinear arithmetic, on positions rounded to 1/256 px. Pixels can move by one level. Axis-aligned crops by whole pixels and turns by multiples of 90° keep their exact bytes.
  - annotate: turned text is composited from a layer the size of its text block instead of the whole image. The bytes can differ in the last bit of a position, so a pixel on the edge of a glyph can move by one level.
  - The core is built with WebAssembly SIMD (`simd128`). It needs Chrome 91, Firefox 89 or Safari 16.4 or later; Node, Deno and Bun support it. Relaxed SIMD stays off.
  
  No option and no API changes.

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.13
  - @sealpixel/plugin-sdk@1.0.0-rc.13

## 1.0.0-rc.12

### Patch Changes

- annotate: `annotate.reorder` with a repeated id keeps the shape once, at its first place. It drew the shape twice before. With `enforce`, `fill: false` and the `palette` also cover the fill of a path and the background of a text, and `configure()` rejects a `defaultStroke` outside `widthRange` or the `palette`. The annotate tool hides the text background control when `fill` is off.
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

- A selected annotation can be resized and turned after it is drawn. A rect, an ellipse and a text carry an optional `rotation` in radians, clockwise about the rect centre; the kernel turns the shape and its text about that centre. A line and an arrow move by their ends; a freeform path scales and turns through its points. The annotate option `transform` (default on) offers the handles; with `enforce`, a turned shape is rejected when it is off.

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
