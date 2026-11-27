---
'@sealpixel/plugin-annotate': patch
---

The `rect` and `ellipse` shapes use the `Area` type of `@sealpixel/plugin-sdk`, and the kernel builds their filled area with the same core code as redact. The edit log format and the rendered pixels do not change.
