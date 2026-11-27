---
'@sealpixel/ui': patch
---

ui: the icon chip in a tool button follows `--sealpixel-radius-sm` instead of a fixed 8px. The default theme keeps its look. Nocturne, studio, minimal and high-contrast round the chip with their own small radius now, as they do every other small control. A `sealpixel-editor::part(tool)` rule that sets the token rounds the chip with the button, which is what the pill-buttons example in the docs and the demo does; its earlier `::part(button)` rule changed nothing, because the nav buttons wear `--sealpixel-radius-pill` in every theme.
