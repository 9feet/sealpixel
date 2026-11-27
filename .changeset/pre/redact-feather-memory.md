---
'@sealpixel/wasm': patch
---

The soft edge of a redact region needs about 6 bytes per pixel of its box instead of about 34. The distance transform stores squared distances as 32-bit values in one buffer for both passes. The rendered bytes do not change. The render budget charges the mask of a region in whole pixels, as the renderer fills it.
