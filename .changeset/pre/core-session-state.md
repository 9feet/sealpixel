---
'@sealpixel/core': patch
---

session: a failed `load()` leaves the session on the previous image. The renderer, the state and the bytes for server renders stay on that image, and a saved log is validated before the renderer switches where possible. When loads overlap, the last one wins and an earlier one rejects with `ABORTED`. `timeTravel()` ignores a non-finite index instead of setting the history index to `NaN`. `whenIdle()` resolves after a superseded `renderPreview()` with previews disabled. `parseEditLog` records the current plugin version after a migration, so a second parse migrates nothing.
