# @sealpixel/c2pa

## 1.0.0-rc.27

### Patch Changes

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.27
  - @sealpixel/core@1.0.0-rc.27

## 1.0.0-rc.26

### Patch Changes

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.26
  - @sealpixel/core@1.0.0-rc.26

## 1.0.0-rc.25

### Patch Changes

- Every package now has npm keywords. The READMEs of `@sealpixel/core`, `@sealpixel/element`, `@sealpixel/astro`, `@sealpixel/vue`, `@sealpixel/svelte`, `@sealpixel/plugin-sdk` and `@sealpixel/plugin-testing` now show the install command, a short example and a link to the documentation. No API changes.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.25
  - @sealpixel/wasm@1.0.0-rc.25

## 1.0.0-rc.24

### Patch Changes

- The events of `<sealpixel-editor>` now have types. `addEventListener('sealpixel:process', (e) => e.detail)` gives `e.detail` the type `ExportResult` in TypeScript. Before, `e` was a plain `Event` and `e.detail` did not compile. The same applies to `sealpixel:ready`, `sealpixel:load` and `sealpixel:change`. `sealpixel:error` gives `SealpixelError | Error`: some errors reach the event as thrown, for example a failed `import()` of a plugin tool. Use `e.detail instanceof SealpixelError` before you read `e.detail.code`.
  
  The code examples in the READMEs of `@sealpixel/react`, `@sealpixel/c2pa` and `@sealpixel/c2pa-sign` now compile as they are. They import every name they use.

## 1.0.0-rc.23

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.23
  - @sealpixel/wasm@1.0.0-rc.23

## 1.0.0-rc.22

### Patch Changes

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.22
  - @sealpixel/core@1.0.0-rc.22

## 1.0.0-rc.21

### Patch Changes

- The C2PA manifest definition writes every redact region as a polygon. A rectangle becomes its four corners. The definition never writes a `rectangle` shape with `width` and `height` again. The public Content Credentials Verify site refused the whole actions assertion when a shape had those two fields, so a signed file with a redaction showed no history there. The site reads vertices. c2patool and the current c2pa-rs read both forms. The ring runs clockwise on the image and starts at the top-left corner, which is also the `origin`. The percentages did not change. The hashes in `fixtures/c2pa-goldens.json` follow the new shape.
- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.21
  - @sealpixel/core@1.0.0-rc.21

## 1.0.0-rc.20

### Minor Changes

- A C2PA manifest definition for every render. The new package `@sealpixel/c2pa` turns an edit log into the JSON that `c2patool --manifest` and the c2pa-rs `Builder` sign with the host's key: one `c2pa.actions` assertion in the vocabulary of the C2PA 2.2 specification, for the original the host attaches as `parentOf` (the Builder adds `c2pa.opened` for it), every action with a `digitalSourceType` (`humanEdits` unless the host says otherwise per stage kind) and the renderer as `softwareAgent`, the redacted regions as `changes` in percent of the output, through the crop and a cover resize and clipped to the frame. A placed sticker or image watermark is `c2pa.edited` with the asset's name, because `c2pa.placed` needs the asset's bytes as an ingredient, which only the signer holds. A stage from a plugin kernel outside the core is `c2pa.edited` with the plugin's name, so `allActionsIncluded` holds. Never `c2pa.redacted`, never `c2pa.watermarked`. Sealpixel does not sign and holds no key.
  
  - The mapping lives in the core, so the native CLI writes the same definition with `sealpixel render --c2pa <file>`, and the parity script checks both against the goldens and signs every one with `c2patool` and a test certificate.
  - `@sealpixel/wasm`: `manifestDefinition(planJson, inputJson)`.
  - `@sealpixel/core`: `compileCorePlan(log, registry, upTo)`, the core plan of a truth render or the kernels that run outside the core.

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.20
  - @sealpixel/wasm@1.0.0-rc.20
