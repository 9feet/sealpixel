---
'@sealpixel/create-plugin': patch
---

Fix the Rust kernel template. The scaffolded `kernel/Cargo.toml` asked for `sealpixel-kernel = "0.1"`, which is not on crates.io, so a `--kernel wasm-rust` plugin did not build. The template now takes the crate from the git repository at the release tag `v<version>`. The build stamps the tag. The README of the template also names `@sealpixel/plugin-testing` instead of the private `@sealpixel/testing`.
