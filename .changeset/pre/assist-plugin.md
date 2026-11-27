---
'@sealpixel/plugin-assist': minor
'@sealpixel/plugins': minor
'@sealpixel/ui': minor
'@sealpixel/element': minor
---

Assisted redaction. A new `assist` plugin, published and supported like sticker and watermark but not in `defaultPlugins`: a host adds `assistPlugin` to `plugins` and installs a tool with a detector, `editor.tools = { assist: createAssistTool(detector) }`. It declares no operations and does no kernel work, so `createDefaultRenderer` ignores it when deciding whether the bundled worker applies — `[...defaultPlugins, assistPlugin]` still renders in the worker. The detector proposes regions on the unedited proxy; the person accepts or rejects them on the stage; an accepted proposal becomes an ordinary `redact.add` with the redact defaults, indistinguishable from a hand-drawn one. Suggestions never enter the edit log. Options: `run` (select, load or manual), `timeoutMs`, `classes`, `minScore`, `maxSuggestions`, `model` (with `inputSize`), `wasmPaths`, `padding`, `mode`, `amount`, `acceptAbove`, `badge`, `showScore`, `adjust`, `bulk`.

`@sealpixel/plugin-assist/plates` is a licence-plate detector on onnxruntime-web, which is an optional peer dependency: the runtime is imported and the model fetched on the first detection, in a worker. The host serves the model and the runtime's `.wasm` files and pins the model by sha256. The SDK ships no weights.

`UiTool` gains two optional members: `onSource(ctx)`, called once for every tool when a new source has loaded, and `badge(ctx)`, a count shown as a bubble on the toolbar button. `<sealpixel-toolbar>` gains a `badges` property and a `badge` part.
