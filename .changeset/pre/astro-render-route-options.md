---
'@sealpixel/astro': minor
---

astro: the object form of `renderRoute` now reaches the injected route. `cors` and `maxMegapixels` configure the handler, as documented. Breaking: without `cors` the route now uses the handler's default and sends no CORS headers, so only the same origin can call it. Before, it answered every origin. Set `cors: '*'` to keep the old behavior.
