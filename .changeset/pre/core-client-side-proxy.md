---
'@sealpixel/core': minor
---

core: the session always builds the preview in the browser and never writes to storage.

- Breaking: `proxy.strategy` is removed. The session decodes every original once in WebAssembly and downscales it itself, whatever its size. It no longer asks a server for a proxy. `proxy.maxSide` stays.
- Breaking: `server.uploadOver` and `server.uploadEndpoint` are removed, and the session never uploads the original. `requestServerRender` and `download({ via: 'server' })` send the original inline, or the `source` reference passed to `requestServerRender`.
