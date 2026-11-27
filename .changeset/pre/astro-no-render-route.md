---
'@sealpixel/astro': minor
---

astro: the integration no longer injects a render route, and the component no longer renders on a server.

- Breaking: the `renderRoute` option, the `SealpixelAstroOptions` type and the `@sealpixel/astro/render-route` entry point are removed. `sealpixel()` takes no options. To render on your server, write your own Astro endpoint with `@sealpixel/render`.
- Breaking: the `serverEndpoint` prop of `SealpixelEditor.astro` is removed.
- `@sealpixel/server` is no longer a dependency.
