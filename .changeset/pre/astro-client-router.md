---
'@sealpixel/astro': patch
---

astro: `SealpixelEditor.astro` hydrates the editors of pages that the `<ClientRouter />` brings in. The client script ran once per full page load, so an editor on a soft-navigated page never got its `src` or edit log. It now also runs on `astro:page-load` and skips editors it already hydrated.
