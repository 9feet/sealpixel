---
'@sealpixel/plugin-sdk': patch
'@sealpixel/plugin-testing': patch
'@sealpixel/plugins': patch
'@sealpixel/plugin-annotate': patch
'@sealpixel/plugin-assist': patch
'@sealpixel/plugin-crop': patch
'@sealpixel/plugin-fill': patch
'@sealpixel/plugin-filter': patch
'@sealpixel/plugin-finetune': patch
'@sealpixel/plugin-frame': patch
'@sealpixel/plugin-redact': patch
'@sealpixel/plugin-resize': patch
'@sealpixel/plugin-sticker': patch
'@sealpixel/plugin-watermark': patch
---

The peer dependency on `@sealpixel/core` is now a caret range, for example `^1.0.0-rc.22`. Before, it was the exact version of the release. A host with a newer `@sealpixel/core` got a peer dependency conflict. `@sealpixel/plugin-testing` now also depends on `@sealpixel/core`, `@sealpixel/plugins` and `@sealpixel/wasm` with a caret range. This lets a plugin project share one copy of `@sealpixel/core` with the test helpers.
