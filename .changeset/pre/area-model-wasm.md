---
'@sealpixel/wasm': minor
'@sealpixel/core': patch
---

The render plan takes two new redact region forms: a `rect` with `rotation`, and an `ellipse` with an optional `rotation`. The turn is in radians, clockwise, about the centre of the rect, and applies in pixels. The C2PA definition records a turned rect as its four turned corners and an ellipse as a 32-vertex polygon that encloses it. Plan validation checks an ellipse like a rect and rejects a rotation that is not finite. The generated plan types of `@sealpixel/core` include the new forms. Existing plans render to the same bytes.
