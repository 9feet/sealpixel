---
'@sealpixel/wasm': patch
---

The WASM binary is built with `png` 0.18, `zune-jpeg` 0.5 and `tiny-skia` 0.12. The PNG encoder keeps deflate level 6 and Paeth on every row, so every golden hash is unchanged: 44 goldens across Node, Deno, Bun and the browsers, and 125 cases against the native CLI. The binary grows by about 60 KB raw and 14 KB compressed.
