---
'@sealpixel/vue': patch
---

vue: the exposed `element`, `getSession`, `getEditLog`, `undo`, `redo`, `export` and `download` are typed on the component instance, so `useTemplateRef<InstanceType<typeof SealpixelEditor>>` needs no local type. The wrapper now listens to `sealpixel:process` only when the parent listens to `process`, so `show-export="auto"` hides Export when nobody handles the result.
