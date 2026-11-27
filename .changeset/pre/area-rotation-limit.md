---
'@sealpixel/wasm': patch
'@sealpixel/plugin-sdk': patch
'@sealpixel/plugin-annotate': patch
'@sealpixel/ui': patch
---

A turned area accepts a `rotation` within -2π..2π, one full turn either way. This applies to a redact `rect` or `ellipse` and to an annotate `rect`, `ellipse` or `text`. The render core and `AreaSchema` reject a larger turn. The kernel takes the angle as a 32-bit float. With a larger turn, the kernel drew another angle than the recorded region, or skipped the region. `@sealpixel/plugin-sdk` exports `MAX_AREA_ROTATION` and `AreaRotationSchema`. The editor writes the turn of an annotation within -π..π.
