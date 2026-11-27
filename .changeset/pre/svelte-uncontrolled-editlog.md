---
'@sealpixel/svelte': patch
---

`<SealpixelEditor>` without `editLog` stays uncontrolled. Before, the component wrote every `sealpixel:change` log back to the element. After the first edit, the element was in controlled mode, and a new `src` loaded with the log of the previous image. Now the component writes `editLog` to the element only after the parent supplies a value. `bind:editLog` still receives every change.
