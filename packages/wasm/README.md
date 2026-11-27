# @sealpixel/wasm

The Sealpixel rendering core compiled to WebAssembly, plus a loader for each runtime. This package contains no logic of its own. Use `@sealpixel/core` for the editor API.

```ts
import { loadSealpixelWasm } from '@sealpixel/wasm';

const wasm = await loadSealpixelWasm();
const decoded = wasm.decode(pngBytes);
const rendered = wasm.renderRgba(decoded, planJson);
const png = wasm.encode(rendered, '{"format":"png"}');
```

The `exports` map selects `index.browser.js` for browsers and workers and `index.node.js` for Node, Deno and Bun. Both return the same `SealpixelWasm` surface backed by the same binary.

## Third-party software

The binary contains third-party Rust crates. `THIRD_PARTY_LICENSES.txt` in this package lists them with their licences. This software is based in part on the work of the Independent JPEG Group.
