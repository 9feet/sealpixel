---
'@sealpixel/plugin-frame': minor
---

With `enforce` and a `palette`, `frame.set` now rejects a frame colour that is not in the palette (`colour is not in the palette`). With `enforce`, `configure` now rejects `defaults.thickness` outside `thicknessRange`, `defaults.radius` outside `radiusRange` and `defaults.color` outside a non-empty `palette`. A stored edit log with a frame colour outside the palette now fails to load when the host sets `enforce` and a `palette`.
