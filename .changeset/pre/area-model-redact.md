---
'@sealpixel/plugin-redact': minor
---

Redact regions use the shared area model of `@sealpixel/plugin-sdk`. A region is a `rect`, an `ellipse` or a `path`. A `rect` and an `ellipse` take an optional `rotation` in radians, clockwise, about the centre of the rect. The plugin writes version 4. A log of an older version loads as it is.

Breaking changes:

- `RedactRegion` is now the `Area` type. Code that handles a region by `kind` must also handle `ellipse`, and a `rect` can carry `rotation`.
- With `enforce`, the plugin checks a region by its `kind` only. A four-point path that forms a turned rectangle is a `path` now. With `shapes: ['rect']`, such a path is rejected. Write a turned rectangle as a `rect` with `rotation`, or add `'path'` to `shapes`.
- The default of `shapes` is `['rect', 'ellipse', 'path']`. Before, it was `['rect', 'path']`.
- `toPlan` leaves out a `rotation` of 0, so the plan of an existing log does not change.
