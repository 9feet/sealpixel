---
'@sealpixel/wasm': patch
---

The C2PA definition records a redact region that holds the centre of every pixel the redaction changed. A redaction gives the full effect to every pixel that the region touches, and such a pixel can reach past the outline. An unturned rect is rounded out to whole source pixels. A turned rect, an ellipse and a freeform path grow by one source pixel, and an ellipse or a path is recorded as the grown convex hull of its outline. The rendered pixels do not change. The C2PA definition of a log with a freeform path changes.
