---
"@sealpixel/astro": patch
"@sealpixel/core": patch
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
"@sealpixel/create-plugin": patch
"sealpixel": patch
---

Republish as 1.0.0-rc.1: the rc.0 packages are not installable.

Their dependencies went to the registry carrying pnpm's `workspace:*`
protocol, so `npm install` fails with EUNSUPPORTEDPROTOCOL. 19 of the 24 are
affected, in `dependencies` or `peerDependencies`. The cause was publishing
with `npm publish`, which writes the manifest verbatim, instead of
`pnpm publish`, which resolves the protocol to the concrete version. A
published version cannot be replaced and unpublishing would lock each name
for 24 hours without freeing the number, so rc.0 is superseded and
deprecated rather than removed.
