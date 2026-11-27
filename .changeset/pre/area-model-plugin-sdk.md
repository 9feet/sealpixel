---
'@sealpixel/plugin-sdk': minor
---

Add the shared area model for plugins that cover or fill a part of the image: the `Area` type (`rect`, `ellipse` or `path`, with an optional `rotation` for a rect or an ellipse), its zod schema `AreaSchema`, `areaToPlan`, which leaves out a `rotation` of 0, and `MAX_AREA_POINTS`.
