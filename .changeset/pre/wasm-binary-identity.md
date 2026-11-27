---
'@sealpixel/wasm': patch
---

wasm: `identity()` now names the binary that runs. A process runs the binary of its first load. Before, a later load with another `module`, or a default load after a load with `module`, reported the hash of the binary it passed, and the render manifest named a binary that did not render. A later load that passes bytes with a different sha256 now fails with `SOURCE_MISMATCH`. A load with the same binary works as before.
