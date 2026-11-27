---
'@sealpixel/plugin-annotate': minor
'@sealpixel/plugin-sticker': minor
'@sealpixel/plugin-watermark': minor
'@sealpixel/plugins': major
---

Breaking: remove `createAnnotatePlugin`, `createStickerPlugin` and `createWatermarkPlugin`. `@sealpixel/plugins` re-exports every plugin, so it loses them too. Use `configure` instead: `annotatePlugin.configure({ fonts })`, `stickerPlugin.configure({ library })` and `watermarkPlugin.configure({ assets })`. The plugins now use the shared schema helpers of `@sealpixel/plugin-sdk`. Their schemas and error messages do not change.
