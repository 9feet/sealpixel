---
'sealpixel': patch
'@sealpixel/astro': patch
'@sealpixel/core': patch
'@sealpixel/create-plugin': patch
'@sealpixel/element': patch
'@sealpixel/plugin-annotate': patch
'@sealpixel/plugin-assist': patch
'@sealpixel/plugin-crop': patch
'@sealpixel/plugin-fill': patch
'@sealpixel/plugin-filter': patch
'@sealpixel/plugin-finetune': patch
'@sealpixel/plugin-frame': patch
'@sealpixel/plugin-redact': patch
'@sealpixel/plugin-resize': patch
'@sealpixel/plugin-sdk': patch
'@sealpixel/plugin-sticker': patch
'@sealpixel/plugin-testing': patch
'@sealpixel/plugin-watermark': patch
'@sealpixel/plugins': patch
'@sealpixel/react': patch
'@sealpixel/render': patch
'@sealpixel/ui': patch
'@sealpixel/vue': patch
'@sealpixel/wasm': patch
---

Source maps now carry the sources inline (`sourcesContent`), and the packages ship no declaration maps. Before, both pointed to `src/` files that the packages do not ship, so debuggers and "Go to Definition" hit a missing file.
