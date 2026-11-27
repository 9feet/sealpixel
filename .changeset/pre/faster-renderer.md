---
'@sealpixel/wasm': minor
'@sealpixel/plugin-finetune': minor
'@sealpixel/plugin-filter': minor
'@sealpixel/plugin-crop': minor
'@sealpixel/plugin-fill': minor
'@sealpixel/plugin-annotate': minor
---

wasm: the renderer is about four times as fast. A 47 MP render with finetune, a filter, a rotated crop, a pixelated region and a text label takes 1.4 s instead of 5.8 s in Node on an Apple M2. Decode and encode are about 15% faster too.

The browser, Node, Deno, Bun and the native core still write the same bytes for the same log. Some of those bytes change, so golden hashes change:

- finetune, filter: the colour matrix, clarity and vignette run in fixed point instead of `f64`. Pixels can move by one level. A matrix coefficient or offset beyond ±32 is clamped to ±32; such a coefficient already saturates almost every pixel.
- crop, fill: a turned or fractional crop samples in integer bilinear arithmetic, on positions rounded to 1/256 px. Pixels can move by one level. Axis-aligned crops by whole pixels and turns by multiples of 90° keep their exact bytes.
- annotate: turned text is composited from a layer the size of its text block instead of the whole image. The bytes can differ in the last bit of a position, so a pixel on the edge of a glyph can move by one level.
- The core is built with WebAssembly SIMD (`simd128`). It needs Chrome 91, Firefox 89 or Safari 16.4 or later; Node, Deno and Bun support it. Relaxed SIMD stays off.

No option and no API changes.
