# @sealpixel/plugin-crop

## 1.0.0-rc.26

### Minor Changes

- The crop tool has a new list of ratios, a custom ratio, an orientation switch and number fields.
  
  - Breaking: the default `aspects` are Free, Original, Square, 3:2, 4:3, 5:4, 7:5, 16:9, 2:1 and 3:1. Before, they were Free, Original, Square, 16:9, 4:3 and 3:2.
  - Breaking: a list of `aspects` with a free entry (`value: null`) permits every ratio. The tool then offers a custom ratio and both orientations of each entry, and `enforce` accepts every ratio. Before, `enforce` accepted the listed ratios only. A list without a free entry is as before.
  - A ratio from the menu keeps the centre and the area of the frame. Before, it kept the top-left corner and the width. The frame keeps its orientation.
  - An orientation button and Shift+X turn the frame from landscape to portrait and back. A quarter turn of the image turns the ratio with the frame.
  - Number fields show the width and the height of the crop in source pixels and the angle. A typed value changes the frame about its centre. 0 gives the largest frame.
  - `defaultAspect` takes -1 for the ratio of the source.
  - Changed: a `defaultAspect` gives the largest centred frame of the ratio when an image loads. Before, the initial operation had the ratio only and the frame was the whole image.
  - Changed: "Reset crop" gives the ratio from `defaultAspect` and the same frame. Before, it gave no ratio.
  - The ratio menu shows the ratio of the crop after a reset and an undo, also when the user picked another entry before.
  - A corner drag, a new frame and the largest frame take the other orientation of a ratio when the list has a free entry.

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.26
  - @sealpixel/plugin-sdk@1.0.0-rc.25

## 1.0.0-rc.25

### Patch Changes

- Every package now has npm keywords. The READMEs of `@sealpixel/core`, `@sealpixel/element`, `@sealpixel/astro`, `@sealpixel/vue`, `@sealpixel/svelte`, `@sealpixel/plugin-sdk` and `@sealpixel/plugin-testing` now show the install command, a short example and a link to the documentation. No API changes.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.25
  - @sealpixel/plugin-sdk@1.0.0-rc.25

## 1.0.0-rc.22

### Patch Changes

- With `shape: 'circle'`, an untouched crop now gives a circle on a source that is not square. Before, the initial operation and the reset of the crop tool wrote the full rect, and the export showed an ellipse. Now both write the largest centred square of the source. With `enforce`, export and server render reject the full rect on a source that is not square. Crops with other shapes do not change.
- With `shape: 'circle'` and `enforce`, export and server render reject a log whose final crop has no round mask, or whose rect is not square in pixels. Without `enforce`, nothing changes.
- Use the shared schema and range helpers of `@sealpixel/plugin-sdk`. The schemas, the error messages and the edit log do not change.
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

## 1.0.0-rc.18

### Patch Changes

- crop: the rotation slider straightens within ±45° instead of ±180°; the ±90° buttons own the quarter turns, so the dial's whole width is a quarter of a turn and a drag moves a quarter as far per pixel. The slider keeps its straightening through a quarter turn, and at exactly ±45° it stays at the end it was put on. The stage eases a rotation hint into its angle, so a key press or a drag turns the picture instead of snapping it; the eased turn stops under `prefers-reduced-motion`. On every dial an arrow key now moves a hundredth of the range and Shift a tenth, each rounded to the step, instead of one step and ten; a key emits `slide` at once and `commit` once the keys have rested for 250 ms, so a held key moves the preview and writes one op, like a drag. Losing focus commits at once. A click on a dial now leaves the keyboard on it: the click's default focus move to the editor no longer undoes the focus the dial gives its input. A click that moves nothing no longer writes an op. The crop plugin's description of the `rotation` option names the slider's range.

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

### Minor Changes

- The crop option `outside` decides what the frame may do at the edge of a rotated image, where the bounding box is larger than the picture. The default `forbid` keeps the frame on the picture: a handle drag stops at the turned image's edge and slides along it, and a rotation shrinks the frame where it must. `allow` lets the frame reach the box, where `fill` paints. UI only; the log carries `rect` and `rotation` either way.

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
