---
"@sealpixel/plugin-crop": patch
---

With `shape: 'circle'` and `enforce`, export and server render reject a log whose final crop has no round mask, or whose rect is not square in pixels. Without `enforce`, nothing changes.
