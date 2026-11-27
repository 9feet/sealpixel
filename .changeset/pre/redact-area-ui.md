---
'@sealpixel/ui': minor
---

The redact tool supports every region kind. The `ellipse` button draws an ellipse. The overlay draws a rect and an ellipse with their `rotation`, and a freeform path. Resize and turn write a `rect` or an `ellipse` with a `rotation`, not a four-point `path`, so `shapes: ['rect']` with `enforce` accepts a turned rect. A turn that lands on a quarter writes an unturned region. When you resize or turn a four-point rectangular path from an older log, the tool writes it as a `rect` with a `rotation`. A move stops where a turned corner reaches the image edge.

The redact panel has a soft-edge slider (`redact.feather`). With a region selected, the slider sets the `feather` of that region. With no selection, it sets the `feather` of the next region. A new region starts with `defaultFeather`. The slider covers `featherRange`, and `feather: false` hides it. Each locale has the new labels `redact.shape.ellipse` and `redact.feather`.
