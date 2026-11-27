---
"@sealpixel/astro": patch
"@sealpixel/core": patch
"@sealpixel/create-plugin": patch
"@sealpixel/element": patch
"@sealpixel/plugin-annotate": patch
"@sealpixel/plugin-crop": patch
"@sealpixel/plugin-fill": patch
"@sealpixel/plugin-filter": patch
"@sealpixel/plugin-finetune": patch
"@sealpixel/plugin-frame": patch
"@sealpixel/plugin-redact": patch
"@sealpixel/plugin-resize": patch
"@sealpixel/plugin-sdk": patch
"@sealpixel/plugin-sticker": patch
"@sealpixel/plugin-testing": patch
"@sealpixel/plugin-watermark": patch
"@sealpixel/plugins": patch
"@sealpixel/react": patch
"@sealpixel/svelte": patch
"@sealpixel/ui": patch
"@sealpixel/vue": patch
"@sealpixel/wasm": patch
"sealpixel": patch
---

Light theme accent contrast (@sealpixel/ui).

The light theme shipped an accent of #d9481f on white, which is 4.29:1 and
below the 4.5:1 that AA requires. It affected the primary Download button and
every label drawn in the accent; the active tool label was worse at 4.35:1,
because accent-soft warms the ground beneath it.

The accent is now #c2410c (5.18:1) and accent-soft drops to 0.08 alpha, which
brings the active label to 4.62:1 with the tint still visible. Anyone shipping
the editor in light mode gets a conforming contrast ratio without changing
anything on their side.

Every package moves together because they are linked; only @sealpixel/ui
changed.
