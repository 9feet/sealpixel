---
'@sealpixel/ui': minor
'@sealpixel/core': minor
---

ui: a tool can declare keys. `hotkey` is a key that makes the tool the active one. The editor now runs `shortcuts`, the keys that act while the tool is active. `UiToolContext.leave()` goes back to the tool that was active before. The crop tool uses them: C makes it active and Enter leaves it. The keys work while the focus is inside the editor, outside a text field.

A click with a pointer no longer leaves the focus on a button, the buttons of the toolbar included. The focus goes to the editor, so Enter after work with the pointer reaches the tool. A press with a pointer on a crop handle, a region or a shape now moves the focus into the editor too. Enter on a focused crop handle now also leaves the tool.

core: `ToolDef` accepts `hotkey`.
