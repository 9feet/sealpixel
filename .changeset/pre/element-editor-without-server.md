---
'@sealpixel/element': minor
---

element: the bundled `<sealpixel-editor>` no longer renders on a server.

- Breaking: the `server` property and the `server-endpoint` attribute are removed, and the re-exported session has no `server` option and no `requestServerRender()`. Above `limits.maxClientMegapixels` Export and Download stay disabled. Render the original outside the browser with `@sealpixel/render`.
