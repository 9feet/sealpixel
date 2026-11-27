---
'@sealpixel/plugin-finetune': patch
---

finetune: `configure()` rejects a `ranges` entry outside the op range of its parameter (`gamma` 0.1..10, `exposure` -3..3, the others -1..1). Such a slider wrote values that the edit log parser then rejected on reload and on the server. With `enforce`, `configure()` also rejects `defaults` for a control that is not in `controls` or outside its range, because the initial operation failed on load and stopped the defaults of the other plugins.
