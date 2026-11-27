---
'@sealpixel/vue': minor
---

vue: the `server` prop of `SealpixelEditor` and the `server` option of `useSealpixel` are removed.

- Breaking: pass no `server`. Above `limits.maxClientMegapixels` the browser cannot export. Render the original outside the browser with `@sealpixel/render`, from the log that `getEditLog()` returns.
