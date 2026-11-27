---
'@sealpixel/plugin-annotate': minor
'@sealpixel/core': minor
'@sealpixel/wasm': minor
'@sealpixel/ui': minor
---

A selected annotation can be resized and turned after it is drawn. A rect, an ellipse and a text carry an optional `rotation` in radians, clockwise about the rect centre; the kernel turns the shape and its text about that centre. A line and an arrow move by their ends; a freeform path scales and turns through its points. The annotate option `transform` (default on) offers the handles; with `enforce`, a turned shape is rejected when it is off.
