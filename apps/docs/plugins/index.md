# Plugins

Every operation in Sealpixel is a plugin: a schema, a reducer and a kernel. The first-party set:

| Plugin | Ops | Stage |
|---|---|---|
| assist¹ ² | none | assist 190 (never planned) |
| redact | `redact.add/update/remove/clear` | redact 200 |
| annotate | `annotate.add/update/remove/reorder/clear` | annotate 300 |
| crop | `crop.set`, `crop.reset` | crop 400 |
| fill | `fill.set` | crop 410 (merged) |
| finetune | `finetune.set`, `finetune.reset` | color 450 |
| filter | `filter.set` | color 460 (merged with finetune) |
| sticker¹ | `sticker.add/update/remove/clear` | sticker 500 |
| frame | `frame.set`, `frame.clear` | frame 600 |
| watermark¹ | `watermark.set`, `watermark.clear` | watermark 700 |
| resize | `resize.set`, `resize.clear` | resize 800 |

Stages run in this order, whatever the order of the ops in the log. The colour stage (finetune and filter) runs after crop, so it works on the output frame: the vignette is centred on the cropped image and the clarity radius follows its shorter side. It also grades what the stages before it drew: annotations take the colour grade, and clarity sharpens redacted regions as the redaction left them, which cannot bring back what a region hides. Stickers, frames and watermarks come after it and keep their own colours.

¹ Published and supported, but not in `defaultPlugins`: a plain editor starts without them. Pass them to switch them on, on the client and on the server alike, and the default UI supplies the matching tool:

```ts
import { defaultPlugins, stickerPlugin, watermarkPlugin } from '@sealpixel/plugins';

editor.plugins = [...defaultPlugins, stickerPlugin, watermarkPlugin];
```

² Its toolbar button appears only when the host also installs a tool with a detector: `editor.tools = { assist: createAssistTool(detector) }`. Registering it costs nothing else — a plugin without operations never reaches the renderer, so the bundled worker still applies. Suggestions live outside the edit log; accepting one dispatches a plain `redact.add`. See [Assisted redaction](../guide/assisted-redaction).

`allPlugins` is the whole first-party set in one array, for a host that wants all of them.

See the [operations reference](./operations) for every field, generated from the zod schemas, and [Writing a plugin](./writing-a-plugin) to add your own.

Regions, shapes and stickers are selected by tapping them on the stage. A trash handle floats above the selection and deletes it; a selected redaction or annotation also carries handles to resize it and one below to turn it (`redact.transform`, `annotate.transform`). A redaction region is a `rect`, an `ellipse` or a freeform `path`, and the shape row of the panel offers each kind in `redact.shapes`. A turned rect or ellipse keeps its kind and carries a `rotation` in radians about its centre, so `shapes: ['rect']` with `enforce` accepts a turned rect. A turn that lands on a quarter writes an unturned rect or ellipse. A turned rectangle that an older log wrote as a four-point `path` becomes a `rect` with a `rotation` when you resize or turn it. A turned rect, ellipse or text annotation carries a `rotation` in radians about its centre, and a line or an arrow moves by its ends; the panels keep only the settings of the selected element, so the image keeps the room. Strengths are configuration rather than controls: a new redaction uses `redact.defaultAmount`, a preset blends with `filter.defaultStrength` (set `filter.strength: true` to show a slider anyway), a watermark uses `watermark.defaults.opacity` and a frame `frame.defaults.thickness`.

A redaction can have a soft edge: `feather` on `redact.add` and `redact.update`, in source pixels from 0 to 512. The soft edge lies only outside the region. Every pixel that the region touches gets the full effect, in every mode, so the region stays fully covered. Outside the region, the effect fades along a smoothstep curve. It is full at the region edge and stops at the distance `feather`. A `feather` of 0 is the hard edge of before. With mosaic, the colours still come from outside the soft edge, so the output carries no information about the covered pixels. The redact panel has a soft-edge slider. With a region selected, the slider sets the soft edge of that region. With no selection, it sets the soft edge of the next region. A new region starts with `defaultFeather`. The slider covers `featherRange`, and `feather: false` hides it. Then each new region uses `defaultFeather`.

<LiveEditor tool="redact" />
