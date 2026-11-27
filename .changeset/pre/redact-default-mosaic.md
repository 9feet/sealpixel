---
'@sealpixel/plugin-redact': minor
'@sealpixel/ui': minor
---

redact: `mosaic` is now the default mode of a new region (was `pixelate`). `mosaic` takes its colours from around the region and never reads a pixel inside it. An accepted assist proposal with `mode: null` takes the redact default, so it becomes `mosaic` too. `pixelate` and `blur` stay in `modes` and stay selectable. To keep the old behavior, set `redact: { defaultMode: 'pixelate' }` in `pluginOptions`. Existing edit logs store the mode of every region, so they render as before.

ui: the redact tool now starts a new region with `redact.defaultMode`. Before, it started with `pixelate` whenever `modes` offered it, whatever `defaultMode` said. A mode that the user picks in the panel still applies to the next regions.
