---
'@sealpixel/wasm': patch
'@sealpixel/c2pa-sign': patch
---

Update the Rust dependencies `serde_json` to 1.0.157 and `p521` to 0.14.1. Both versions fix published advisories (RUSTSEC-2026-0649, RUSTSEC-2026-0650 and RUSTSEC-2026-0659 for `serde_json`, RUSTSEC-2026-0662 for `p521`). Update `ecdsa` to 0.17.1 and `serde` to 1.0.230, because crates.io yanked the versions in use.
