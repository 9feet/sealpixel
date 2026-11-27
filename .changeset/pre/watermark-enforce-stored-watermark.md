---
"@sealpixel/plugin-watermark": patch
---

With `enforce`, `watermark.set` checks the watermark that the operation stores, not only the fields that it names. A set that starts a new watermark fills the other fields from the built-in values (anchor `br`, margin 16, scale 0.2, opacity 0.6), not from `defaults`. Before, a set without `anchor` could store `br` when `anchors` did not offer it.
