---
'@sealpixel/ui': minor
---

ui: `<sealpixel-editor>` no longer renders on a server.

- Breaking: the `server` property and the `server-endpoint` attribute are removed. Download no longer falls back to a server render.
- Above `limits.maxClientMegapixels` the Export and Download buttons stay disabled, because the browser does not hold the full resolution. Render the original outside the browser with `@sealpixel/render`, from the log that `getEditLog()` returns.
