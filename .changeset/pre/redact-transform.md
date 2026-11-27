---
'@sealpixel/plugin-redact': minor
'@sealpixel/ui': minor
---

A selected redaction can be resized and turned after it is drawn: eight handles on its edges and corners, one below to turn it about its centre, with a snap at every quarter turn. A resized rectangle stays a `rect`; a turned one is written as a four-point `path`, which every renderer already understands, so the edit log, the server and the parity of the render are untouched. A freeform path resizes and turns through its points. The redact option `transform` (default on) offers the handles; it shapes the UI only.
