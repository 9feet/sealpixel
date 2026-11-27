---
"@sealpixel/plugin-crop": patch
"@sealpixel/ui": patch
---

With `shape: 'circle'`, an untouched crop now gives a circle on a source that is not square. Before, the initial operation and the reset of the crop tool wrote the full rect, and the export showed an ellipse. Now both write the largest centred square of the source. With `enforce`, export and server render reject the full rect on a source that is not square. Crops with other shapes do not change.
