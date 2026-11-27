---
'@sealpixel/c2pa': minor
'@sealpixel/core': minor
'@sealpixel/wasm': minor
---

A C2PA manifest definition for every render. The new package `@sealpixel/c2pa` turns an edit log into the JSON that `c2patool --manifest` and the c2pa-rs `Builder` sign with the host's key: one `c2pa.actions` assertion in the vocabulary of the C2PA 2.2 specification, for the original the host attaches as `parentOf` (the Builder adds `c2pa.opened` for it), every action with a `digitalSourceType` (`humanEdits` unless the host says otherwise per stage kind) and the renderer as `softwareAgent`, the redacted regions as `changes` in percent of the output, through the crop and a cover resize and clipped to the frame. A placed sticker or image watermark is `c2pa.edited` with the asset's name, because `c2pa.placed` needs the asset's bytes as an ingredient, which only the signer holds. A stage from a plugin kernel outside the core is `c2pa.edited` with the plugin's name, so `allActionsIncluded` holds. Never `c2pa.redacted`, never `c2pa.watermarked`. Sealpixel does not sign and holds no key.

- The mapping lives in the core, so the native CLI writes the same definition with `sealpixel render --c2pa <file>`, and the parity script checks both against the goldens and signs every one with `c2patool` and a test certificate.
- `@sealpixel/wasm`: `manifestDefinition(planJson, inputJson)`.
- `@sealpixel/core`: `compileCorePlan(log, registry, upTo)`, the core plan of a truth render or the kernels that run outside the core.
