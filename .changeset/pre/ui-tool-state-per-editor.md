---
'@sealpixel/ui': patch
---

Fix shared tool state between two editors on one page. The built-in tools kept their transient state in the module, so a selection, a drag, a crop that settles or a mode pick in one `<sealpixel-editor>` changed the other. Each editor now has its own tool state. One editor works as before.
