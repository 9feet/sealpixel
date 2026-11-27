---
'@sealpixel/ui': patch
---

Crop: an undo or a redo now changes what the stage shows. The settled view — the preview clipped to the crop, the gizmo faded out — lived only in the tool's own state, so a crop that changed without passing through the tool left the stage clipped to the crop that had just been undone.
