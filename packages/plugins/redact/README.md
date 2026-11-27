# @sealpixel/plugin-redact

Pixelate, blur or mosaic regions of an image. Regions are in image space, amounts in source pixels.

`pixelate` and `blur` compute the result from the pixels under the region, so it still carries information about them. `mosaic` takes its colours from around the region and never reads a pixel inside it. Use `mosaic` for licence plates, faces and anything else that identifies a person. `mosaic` is the default mode of a new region. Set `defaultMode: 'pixelate'` to start new regions as `pixelate`.

A pixelate cell is never smaller than 2 rendered pixels. The options `defaultAmount` and `amountRange.min` therefore start at 2. An op with a smaller amount still loads and renders cells of 2 pixels.
