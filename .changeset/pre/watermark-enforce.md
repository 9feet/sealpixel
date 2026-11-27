---
'@sealpixel/plugin-watermark': minor
---

watermark: a new `enforce` option (default `false`), as in crop, filter, fill, sticker and annotate. **Behavior change:** `anchors`, `text`, `image`, `scaleRange` and `opacityRange` now reject a `watermark.set` only with `enforce: true`. Without it they shape the tool only, so edit logs that were rejected before, for example with `scale` 1.5 or 0.01, are now accepted on the client and the server. Set `enforce: true` to keep the old rejection. `lock` applies as before, with or without `enforce`. With `enforce`, `configure()` rejects defaults that the constraints reject, including the built-in `anchor` `br`, `scale` 0.2 and `opacity` 0.6 when `defaults` does not set them.
