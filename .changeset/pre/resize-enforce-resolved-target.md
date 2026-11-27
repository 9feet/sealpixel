---
'@sealpixel/plugin-resize': patch
---

resize: with `enforce`, validation checks the target that the operation produces, not only the fields it names. A new target without `fit` resolves to `contain` and is rejected when `contain` is not in `fits`. With `max`, a target must name both `width` and `height`, because the core derives a missing side from the aspect ratio and nothing bounded it. With `enforce` and `max`, `configure()` rejects a preset with one side or a preset above `max`.
