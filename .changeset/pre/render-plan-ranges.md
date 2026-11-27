---
'@sealpixel/wasm': patch
---

core: the render plan check now has upper bounds. A redaction region must lie in 0..1, a redaction amount must be at most 4096, a crop rect must lie in 0..1 and a resize target must be at most 65535 pixels per side. These are the ranges that the plugin schemas accept. A plan outside them is `INVALID_PLAN`. Before, some of these plans stopped the render with a panic or ran for a long time. Plans inside the ranges render as before.
