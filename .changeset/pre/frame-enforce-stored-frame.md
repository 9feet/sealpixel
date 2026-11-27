---
"@sealpixel/plugin-frame": patch
---

With `enforce`, `frame.set` checks the frame that the operation stores, not only the fields that it names. A set that starts a new frame fills the other fields from the built-in values (`solid`, white, 24, 0). Before, a set without `style` could store `solid` when `styles` did not offer it.
