---
'@sealpixel/core': minor
'@sealpixel/wasm': minor
'@sealpixel/render': minor
---

A render can be verified later. `render({ manifest: true })` returns a render manifest: the hash and the size of the original, the edit log with its index, the compiled core plan when every stage ran in the core, the plugin versions, this renderer's identity and the hash of the rendered pixels. `renderer.verify({ manifest, original, output })` in `@sealpixel/render` renders the log on the original again and compares, check by check: the source, the log, the plugins, the pixels and, when given, the output file. The pixel hash covers the pixels before encoding, so a file that was tagged or signed after the render still verifies, and the report says whether the bytes are still identical. The native CLI writes the same manifest with `render --manifest` and reads it with `verify`, for every render whose stages ran in the core.

- `@sealpixel/wasm`: `pixelHash(image)` and `identity()`, which names the build by its npm version and the sha256 of its binary.
- The core crate's version now follows the npm packages, so `version()` and `coreVersion` report `1.0.0-rc.15` instead of `0.0.0`. `pnpm version-packages` keeps them in step and CI checks it.
