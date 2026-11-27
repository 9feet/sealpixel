---
'@sealpixel/wasm': patch
---

core: a truth render with `upscale: true` now produces the resize target, also above the source size; only a proxy stays capped at its own size. A resize beyond the core's pixel limit is `TOO_LARGE` instead of a crash. Rotated stickers, watermarks and annotations take `sin` and `cos` from `libm`, so the native build draws the same pixels as the wasm build at every angle. A short arrow no longer draws its head behind its tail. `renderRgba` refuses a buffer that is not the plan's source at `proxyScale` with `SOURCE_MISMATCH`, for example an image whose EXIF orientation swapped its sides.
