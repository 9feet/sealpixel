---
"@sealpixel/ui": patch
"@sealpixel/react": patch
"@sealpixel/c2pa": patch
"@sealpixel/c2pa-sign": patch
---

The events of `<sealpixel-editor>` now have types. `addEventListener('sealpixel:process', (e) => e.detail)` gives `e.detail` the type `ExportResult` in TypeScript. Before, `e` was a plain `Event` and `e.detail` did not compile. The same applies to `sealpixel:ready`, `sealpixel:load` and `sealpixel:change`. `sealpixel:error` gives `SealpixelError | Error`: some errors reach the event as thrown, for example a failed `import()` of a plugin tool. Use `e.detail instanceof SealpixelError` before you read `e.detail.code`.

The code examples in the READMEs of `@sealpixel/react`, `@sealpixel/c2pa` and `@sealpixel/c2pa-sign` now compile as they are. They import every name they use.
