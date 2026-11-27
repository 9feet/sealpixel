---
'@sealpixel/ui': patch
---

ui: `--sealpixel-font-size` now sizes every text in the editor. The token sat on each component's host, but the toolbar labels, the dial and stepper labels and values, the nav status, the panel fields, hints and inputs, the zoom badge, the toast and the error banner each set a fixed pixel size and did not follow it. They are multiples of the token now, with the same sizes at the default of 14px.
