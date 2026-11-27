---
'@sealpixel/c2pa-sign': minor
---

A new package that signs a C2PA manifest into a rendered file with a key the host holds. `sign({ image, format, definition, parent, signer })` takes the definition from `@sealpixel/c2pa`, attaches the original as the `parentOf` ingredient, hands the bytes to sign to the host's `signer.sign` and writes the manifest store into the file; `read()` returns the file's manifest store as c2pa-rs reports it. The signer is the host's function over a KMS, a subprocess or a file key, with its algorithm and certificate chain; the key never enters the module. `@sealpixel/c2pa-sign/local` has a signer over `node:crypto` for development and tests. c2pa-rs 0.91 through its `Context` API, compiled to a WebAssembly module of its own beside the core, for Node, Deno, Bun and Lambda; a timestamp authority is reached with `fetch`.

The package is licensed under the Business Source License 1.1 with an Additional Use Grant of "None": every production use needs the Sealpixel Provenance License in `LICENSE-PROVENANCE.md`. The root licence carves the package out. `@sealpixel/c2pa` and the rest of Sealpixel stay as they were.
