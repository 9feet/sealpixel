---
'@sealpixel/plugin-annotate': patch
'@sealpixel/ui': patch
---

annotate: `annotate.reorder` with a repeated id keeps the shape once, at its first place. It drew the shape twice before. With `enforce`, `fill: false` and the `palette` also cover the fill of a path and the background of a text, and `configure()` rejects a `defaultStroke` outside `widthRange` or the `palette`. The annotate tool hides the text background control when `fill` is off.
