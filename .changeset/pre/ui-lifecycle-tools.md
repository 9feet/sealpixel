---
'@sealpixel/ui': patch
---

editor: a move in the DOM (an append into another parent, a portal, a keyed reorder) keeps the session, the edit history and the stage gestures. An editor that stays out of the document loads its source again with its edit log when it is connected again. `null` for `editLog` or `defaultEditLog` means no saved log. A `dictionary` is merged over the shipped locale, so it changes only the strings it names. Cmd/Ctrl+Z inside a panel text field undoes the typing, not the edit log. Linked resize keeps the aspect of the output after crop and turn, and its fields rest on that size. The crop tool shows the image without the resize, so a `cover` or `fill` resize no longer moves the gizmo off the image. New text uses the first configured font, `defaultText` and a size inside `sizeRange`.
