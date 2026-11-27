---
'@sealpixel/wasm': patch
---

core: the work limit now charges a turned text by the layer that it is drawn on, and by the pixels that the layer covers when it is composited. Before, each turned text cost two full images, so a plan with about 16 short turned texts on a 4-megapixel image stopped with `TOO_LARGE`. Rendered output does not change.
