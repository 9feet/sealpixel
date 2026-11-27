//! Signs a C2PA manifest into a rendered file. The wasm module behind
//! `@sealpixel/c2pa-sign`, built from c2pa-rs beside the core, so the core's
//! size does not change.
//!
//! The key never enters this module. The host gives a signer: the algorithm,
//! the certificate chain and a function that signs bytes, which may call a
//! KMS, a subprocess or a file key. This module hands the bytes to sign over,
//! takes the signature back and writes the manifest store into the file.
//!
//! c2pa-rs through its `Context` API: `Builder::from_context` with the manifest
//! definition, `Reader::from_context` for the report. The definition is what
//! `@sealpixel/c2pa` writes; the host attaches the original as the parent.

#[cfg(target_arch = "wasm32")]
mod wasm;
#[cfg(target_arch = "wasm32")]
pub use wasm::*;
