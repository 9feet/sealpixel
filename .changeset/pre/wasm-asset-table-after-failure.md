---
'@sealpixel/wasm': patch
---

wasm: a render that stops inside the core no longer leaves the asset table locked. Before, every later `assetPut` and `assetClear` on the same instance threw until the process restarted.
