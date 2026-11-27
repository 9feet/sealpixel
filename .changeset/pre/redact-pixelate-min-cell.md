---
'@sealpixel/plugin-redact': patch
'@sealpixel/plugin-assist': patch
'@sealpixel/wasm': patch
---

redact: a pixelated region never keeps its original pixels. A pixelate cell is now at least 2 rendered pixels, on the original and on a proxy, whatever the amount. A cell of one pixel was the pixel itself, so an amount of 1 or less left the region as it was. A corner cell that the image edge cuts to one pixel takes its mean from the two by two pixels that end there. Ops with a smaller amount still load and now render cells of 2 pixels. The options `redact.defaultAmount`, `redact.amountRange.min` and `assist.amount` now start at 2. With `enforce`, `shapes: ['rect']` now accepts a turned rectangle, which the turn handle writes as a four-point path. The redact plugin moves to version 3. Logs written by earlier versions read unchanged.
