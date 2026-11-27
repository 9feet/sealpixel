---
'@sealpixel/svelte': minor
---

svelte: `<SealpixelEditor>` matches its documentation and the React and Vue wrappers. `onready` now runs for the session that the element creates on insertion; that event fired before the listener was attached. A new `onchange` prop receives `{ log, index }` on every change, for uncontrolled use with `defaultEditLog`. The component now exports `export` through `bind:this`. A change of another prop, such as `locale`, no longer resets the tool that the user picked to the `activeTool` prop.
