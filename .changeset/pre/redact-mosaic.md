---
'@sealpixel/plugin-redact': minor
'@sealpixel/plugin-assist': minor
'@sealpixel/core': minor
'@sealpixel/wasm': minor
'@sealpixel/ui': minor
---

redact: a `mosaic` mode that never reads the pixels it covers. Each cell takes its colour from the pixels around the region and a brightness variation from its grid position, and every pixel the region touches is covered in full. `pixelate` and `blur` compute their result from the covered pixels and stay unchanged. The redact plugin moves to version 2. Logs written by version 1 read unchanged.
