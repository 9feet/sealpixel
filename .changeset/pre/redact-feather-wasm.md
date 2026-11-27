---
'@sealpixel/wasm': minor
'@sealpixel/core': patch
---

A redaction in the render plan takes `feather`, a soft edge outside the region in logical source pixels, from 0 to 512. The distance is an exact Euclidean distance transform in integer arithmetic, so the native and the WebAssembly builds give the same bytes. Mosaic still takes its colours from outside the soft edge. The work budget charges the larger box and the distance transform. The C2PA definition grows the recorded region by the soft edge and names it in the description and in the `dev.sealpixel.redact` parameters. A plan without `feather` renders to the same bytes as before. The generated plan types of `@sealpixel/core` include the field.
