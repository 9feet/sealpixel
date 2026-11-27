---
'@sealpixel/ui': patch
---

editor: loading a source shows the Sealpixel mark with its inner square breathing, in the muted foreground colour, in place of the bare "Loading image" text, and the first preview fades in over the stage instead of cutting in; the fade sits on the `viewport` part. Both stop under `prefers-reduced-motion`. The `empty` part keeps its name and its `role="status"`.
