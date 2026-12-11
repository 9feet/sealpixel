# @sealpixel/c2pa-sign

## 1.0.0-rc.26

### Patch Changes

- Update the Rust dependencies `serde_json` to 1.0.157 and `p521` to 0.14.1. Both versions fix published advisories (RUSTSEC-2026-0649, RUSTSEC-2026-0650 and RUSTSEC-2026-0659 for `serde_json`, RUSTSEC-2026-0662 for `p521`). Update `ecdsa` to 0.17.1 and `serde` to 1.0.230, because crates.io yanked the versions in use.

## 1.0.0-rc.25

### Patch Changes

- Every package now has npm keywords. The READMEs of `@sealpixel/core`, `@sealpixel/element`, `@sealpixel/astro`, `@sealpixel/vue`, `@sealpixel/svelte`, `@sealpixel/plugin-sdk` and `@sealpixel/plugin-testing` now show the install command, a short example and a link to the documentation. No API changes.
- Update the Rust dependencies `url` to 2.5.9 and `curve25519-dalek` 5 to 5.1.0. Both versions fix a published advisory (RUSTSEC-2026-0592 and RUSTSEC-2026-0620).

## 1.0.0-rc.24

### Patch Changes

- The events of `<sealpixel-editor>` now have types. `addEventListener('sealpixel:process', (e) => e.detail)` gives `e.detail` the type `ExportResult` in TypeScript. Before, `e` was a plain `Event` and `e.detail` did not compile. The same applies to `sealpixel:ready`, `sealpixel:load` and `sealpixel:change`. `sealpixel:error` gives `SealpixelError | Error`: some errors reach the event as thrown, for example a failed `import()` of a plugin tool. Use `e.detail instanceof SealpixelError` before you read `e.detail.code`.
  
  The code examples in the READMEs of `@sealpixel/react`, `@sealpixel/c2pa` and `@sealpixel/c2pa-sign` now compile as they are. They import every name they use.

## 1.0.0-rc.23

### Patch Changes

- The package now ships `THIRD_PARTY_LICENSES.txt`. It lists the third-party Rust crates compiled into the WebAssembly binary, with the full text of each licence. Before, the package shipped these crates without their licence notices.

## 1.0.0-rc.20

### Minor Changes

- A new package that signs a C2PA manifest into a rendered file with a key the host holds. `sign({ image, format, definition, parent, signer })` takes the definition from `@sealpixel/c2pa`, attaches the original as the `parentOf` ingredient, hands the bytes to sign to the host's `signer.sign` and writes the manifest store into the file; `read()` returns the file's manifest store as c2pa-rs reports it. The signer is the host's function over a KMS, a subprocess or a file key, with its algorithm and certificate chain; the key never enters the module. `@sealpixel/c2pa-sign/local` has a signer over `node:crypto` for development and tests. c2pa-rs 0.91 through its `Context` API, compiled to a WebAssembly module of its own beside the core, for Node, Deno, Bun and Lambda; a timestamp authority is reached with `fetch`.
  
  The package is licensed under the Business Source License 1.1 with an Additional Use Grant of "None": every production use needs the Sealpixel Provenance License in `LICENSE-PROVENANCE.md`. The root licence carves the package out. `@sealpixel/c2pa` and the rest of Sealpixel stay as they were.
