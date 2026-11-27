---
'@sealpixel/plugin-assist': minor
'@sealpixel/ui': minor
---

A `Detection` can carry an optional `polygon` and an optional `reason`. The assist tool shows the outline, uses the box around it as the rect, and names the label and the reason on the accept and reject handles. An accepted polygon becomes a `path` region that covers the polygon and `padding` around it, if `redact.shapes` includes `path`. Otherwise it becomes the padded rect. `toRedactAdd` also takes a `{ kind: 'path', points }` area. A rect argument still gives a rect region type. New helpers: `usablePolygon`, `padPolygon` and `polygonBounds`.
