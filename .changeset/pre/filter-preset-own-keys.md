---
"@sealpixel/plugin-filter": patch
---

`filter.set` rejects a preset name that is not a built-in preset, also when the name is a property of every JavaScript object, such as `constructor` or `toString`. Before, the schema accepted these names.
