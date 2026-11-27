---
'@sealpixel/ui': patch
---

The settings bar takes no height when the open tool has nothing to put in it.

A tool renders its own structure, and a structure can hold nothing: crop with
`rotation`, `flip` and `reset` off and one enforced aspect emits two empty
wrappers. The bar is a fixed height on purpose, so that reserved an empty
bordered surface and took the same height off the stage — with
`--sealpixel-panel-size: 240px` that was 240 px of nothing against a 178 px
stage, and the image rendered at 10 percent of its size.

The bar is read after each render and collapses when it holds neither a
control nor a word. Nothing changes for a tool that has settings.
