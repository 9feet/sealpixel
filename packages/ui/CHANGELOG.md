# @sealpixel/ui

## 1.0.0-rc.27

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.27
  - @sealpixel/plugins@1.0.0-rc.26

## 1.0.0-rc.26

### Minor Changes

- The crop tool has a new list of ratios, a custom ratio, an orientation switch and number fields.
  
  - Breaking: the default `aspects` are Free, Original, Square, 3:2, 4:3, 5:4, 7:5, 16:9, 2:1 and 3:1. Before, they were Free, Original, Square, 16:9, 4:3 and 3:2.
  - Breaking: a list of `aspects` with a free entry (`value: null`) permits every ratio. The tool then offers a custom ratio and both orientations of each entry, and `enforce` accepts every ratio. Before, `enforce` accepted the listed ratios only. A list without a free entry is as before.
  - A ratio from the menu keeps the centre and the area of the frame. Before, it kept the top-left corner and the width. The frame keeps its orientation.
  - An orientation button and Shift+X turn the frame from landscape to portrait and back. A quarter turn of the image turns the ratio with the frame.
  - Number fields show the width and the height of the crop in source pixels and the angle. A typed value changes the frame about its centre. 0 gives the largest frame.
  - `defaultAspect` takes -1 for the ratio of the source.
  - Changed: a `defaultAspect` gives the largest centred frame of the ratio when an image loads. Before, the initial operation had the ratio only and the frame was the whole image.
  - Changed: "Reset crop" gives the ratio from `defaultAspect` and the same frame. Before, it gave no ratio.
  - The ratio menu shows the ratio of the crop after a reset and an undo, also when the user picked another entry before.
  - A corner drag, a new frame and the largest frame take the other orientation of a ratio when the list has a free entry.
- A drag of the crop frame follows new rules.
  
  - A corner or an edge pulled past the fixed side turns the frame over. Before, the frame stopped at 2 % of the image.
  - The smallest frame is one screen pixel on a side.
  - With a ratio set, the longer pull of a corner gives the size, and an edge grows the frame equally on both sides of its middle. Before, an edge kept the top or the left side.
  - Shift holds the ratio of a frame that has no ratio set. Alt resizes the frame about its centre. Escape cancels the drag.
  - A corner turns a ratio from landscape to portrait when `aspects` has the ratio in both orientations.
  - Breaking: `applyDrag` is no longer an export of `@sealpixel/ui`.
- The crop tool has a new frame, and the view no longer changes after a release.
  
  - The whole image stays on the stage while the crop tool is active. A mask darkens the part that the crop removes. Before, the preview was clipped to the crop half a second after a release, and the frame faded out.
  - The frame has a corner handle at each corner and a bar on each edge, in place of eight round handles. An edge takes a drag along its whole length.
  - During a drag, the handles are hidden and a rule-of-thirds grid shows. Before, the grid showed all the time.
  - Two labels give the size of the crop in source pixels.
  - The mask is black in every theme. Before, it had the background colour of the theme.
  - New custom properties set the colours: `--sealpixel-crop-mask`, `--sealpixel-crop-mask-opacity`, `--sealpixel-crop-handle`, `--sealpixel-crop-grid`, `--sealpixel-crop-label-bg`, `--sealpixel-crop-label-border` and `--sealpixel-crop-label-fg`.
- The crop tool takes a press outside the frame.
  
  - A drag that starts near a corner, outside the frame, turns the image about the centre of the frame. A drag with Cmd held on an Apple system, or with Ctrl held on other systems, turns it from any point. A grid of straight lines shows during the turn. `--sealpixel-crop-turn-grid` sets its colour.
  - A drag that starts further away draws a new frame. When the crop is the whole image, a drag on the image draws one too.
  - A click on the image outside the frame gives the largest frame that the ratio permits.
  - The rotation slider turns the image about the centre of the frame. Before, it turned the image about the image centre.
  - A turn back gives the frame the size from before the turns. At 0° that can be the whole image. Before, one pixel on each side stayed outside the frame.
  - Changed: a mouse drag outside the frame no longer moves the view in the crop tool. A wheel or two fingers move it. A double tap outside the frame no longer fits the view there. The zoom badge does.
  - `ctx.hint` takes `pivot` with `rotate`: the point in preview pixels that the preview turns about. The stage keeps that point in place when the render lands.
  - `GestureController` gives no drag and no tap for a pointer whose `pointerdown` has its default prevented. A second pointer ends that, so two fingers still pinch.
- ui: a tool can declare keys. `hotkey` is a key that makes the tool the active one. The editor now runs `shortcuts`, the keys that act while the tool is active. `UiToolContext.leave()` goes back to the tool that was active before. The crop tool uses them: C makes it active and Enter leaves it. The keys work while the focus is inside the editor, outside a text field.
  
  A click with a pointer no longer leaves the focus on a button, the buttons of the toolbar included. The focus goes to the editor, so Enter after work with the pointer reaches the tool. A press with a pointer on a crop handle, a region or a shape now moves the focus into the editor too. Enter on a focused crop handle now also leaves the tool.
  
  core: `ToolDef` accepts `hotkey`.
- Redact, assist and annotate show the picture with the turn and the flip of the crop, and a change of tool no longer shows a wrong frame.
  
  - Fixed: after a crop with a rotation or a flip, redact, assist and annotate showed the image without them. The stage now turns the image before the crop, so the picture has the orientation of the result. The shapes stay in image space, and the edit log does not change.
  - A new rectangle, ellipse or text box is straight on screen: on a tilted picture it gets a `rotation`. The arrow keys move a shape along the screen axes.
  - New for a tool: `ctx.stage.axis` and `ctx.stage.vector(dx, dy)` give the turn of the stage. `ctx.stage.toImage` goes through the turn.
  - Fixed: when the crop tool closes, the result first showed at the top left corner of the image and moved from there. It now shows on top of the crop frame and moves from there.
  - Fixed: after a change of tool, the frame or the shapes of the new tool lay on the picture of the tool before until the render was there. The stage now keeps the overlay and the clip of the tool before for that time. That overlay takes no pointer and no key.
  - New in the session: `getPreviewTransform()` gives the transform that `setPreviewTransform` set. The editor uses it to see that two tools show the same view.

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.26
  - @sealpixel/plugins@1.0.0-rc.26

## 1.0.0-rc.25

### Patch Changes

- Every package now has npm keywords. The READMEs of `@sealpixel/core`, `@sealpixel/element`, `@sealpixel/astro`, `@sealpixel/vue`, `@sealpixel/svelte`, `@sealpixel/plugin-sdk` and `@sealpixel/plugin-testing` now show the install command, a short example and a link to the documentation. No API changes.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.25
  - @sealpixel/plugins@1.0.0-rc.25

## 1.0.0-rc.24

### Patch Changes

- The events of `<sealpixel-editor>` now have types. `addEventListener('sealpixel:process', (e) => e.detail)` gives `e.detail` the type `ExportResult` in TypeScript. Before, `e` was a plain `Event` and `e.detail` did not compile. The same applies to `sealpixel:ready`, `sealpixel:load` and `sealpixel:change`. `sealpixel:error` gives `SealpixelError | Error`: some errors reach the event as thrown, for example a failed `import()` of a plugin tool. Use `e.detail instanceof SealpixelError` before you read `e.detail.code`.
  
  The code examples in the READMEs of `@sealpixel/react`, `@sealpixel/c2pa` and `@sealpixel/c2pa-sign` now compile as they are. They import every name they use.

## 1.0.0-rc.23

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.23
  - @sealpixel/plugins@1.0.0-rc.22

## 1.0.0-rc.22

### Minor Changes

- A `Detection` can carry an optional `polygon` and an optional `reason`. The assist tool shows the outline, uses the box around it as the rect, and names the label and the reason on the accept and reject handles. An accepted polygon becomes a `path` region that covers the polygon and `padding` around it, if `redact.shapes` includes `path`. Otherwise it becomes the padded rect. `toRedactAdd` also takes a `{ kind: 'path', points }` area. A rect argument still gives a rect region type. New helpers: `usablePolygon`, `padPolygon` and `polygonBounds`.
- The redact, annotate and crop tools now work with the keyboard alone. In the redact and annotate tools, Enter or Space on the focused image adds a region or a shape of the current kind at the centre of the view. The new element takes focus. The resize handles, the line ends, the turn knob and the crop handles and frame now take focus. Arrow keys resize or move by one screen pixel, and Shift gives ten. The turn knob is an ARIA slider: arrow keys turn by one degree, Shift and PageUp or PageDown by 15 degrees, and Home and End go to −180° and 180°. A held key changes the preview, and the release writes one update. After a resize or a crop from the keyboard, the live region of the editor gives the new size. Pointer behaviour does not change.
- The redact tool supports every region kind. The `ellipse` button draws an ellipse. The overlay draws a rect and an ellipse with their `rotation`, and a freeform path. Resize and turn write a `rect` or an `ellipse` with a `rotation`, not a four-point `path`, so `shapes: ['rect']` with `enforce` accepts a turned rect. A turn that lands on a quarter writes an unturned region. When you resize or turn a four-point rectangular path from an older log, the tool writes it as a `rect` with a `rotation`. A move stops where a turned corner reaches the image edge.
  
  The redact panel has a soft-edge slider (`redact.feather`). With a region selected, the slider sets the `feather` of that region. With no selection, it sets the `feather` of the next region. A new region starts with `defaultFeather`. The slider covers `featherRange`, and `feather: false` hides it. Each locale has the new labels `redact.shape.ellipse` and `redact.feather`.
- redact: `mosaic` is now the default mode of a new region (was `pixelate`). `mosaic` takes its colours from around the region and never reads a pixel inside it. An accepted assist proposal with `mode: null` takes the redact default, so it becomes `mosaic` too. `pixelate` and `blur` stay in `modes` and stay selectable. To keep the old behavior, set `redact: { defaultMode: 'pixelate' }` in `pluginOptions`. Existing edit logs store the mode of every region, so they render as before.
  
  ui: the redact tool now starts a new region with `redact.defaultMode`. Before, it started with `pixelate` whenever `modes` offered it, whatever `defaultMode` said. A mode that the user picks in the panel still applies to the next regions.

### Patch Changes

- The redact tool accepts the `ellipse` entry of the redact option `shapes` in its types. The tool does not draw an ellipse or a turned rect yet. With the default options, its shape row shows an `ellipse` button, which draws a freeform path until the tool supports the ellipse.
- A turned area accepts a `rotation` within -2π..2π, one full turn either way. This applies to a redact `rect` or `ellipse` and to an annotate `rect`, `ellipse` or `text`. The render core and `AreaSchema` reject a larger turn. The kernel takes the angle as a 32-bit float. With a larger turn, the kernel drew another angle than the recorded region, or skipped the region. `@sealpixel/plugin-sdk` exports `MAX_AREA_ROTATION` and `AreaRotationSchema`. The editor writes the turn of an annotation within -π..π.
- With `shape: 'circle'`, an untouched crop now gives a circle on a source that is not square. Before, the initial operation and the reset of the crop tool wrote the full rect, and the export showed an ellipse. Now both write the largest centred square of the source. With `enforce`, export and server render reject the full rect on a source that is not square. Crops with other shapes do not change.
- Fix a second session on mount in React and Svelte. These frameworks set the element properties after they insert the element. `<sealpixel-editor>` created its session on connection with the default plugins. When `plugins`, `renderer`, `limits`, `assets` or `pluginOptions` arrived, the element disposed that session, created a second one and fired `sealpixel:ready` again. With custom plugins, `onReady` ran twice. The element now creates its first session in its first update, after the framework sets the properties. `sealpixel:ready` fires once for each session. It now fires in a microtask after the connection, not during the connection. The React and Svelte wrappers no longer deliver the first `sealpixel:ready` themselves.
- A focused shape on the stage no longer shows a thick frame around its bounding box at a high zoom. The focus colour on its stroke now shows the focus alone. A focused handle shows the focus colour on its circle.
- A shape on the stage that the tool focuses right after it is drawn no longer shows the browser's focus ring around its bounding box.
- The `<sealpixel-editor>` source is now in smaller modules. The styles, the empty state, the toast, the settings bar checks and the undo and redo shortcuts each have their own file. The element, its properties, events, parts and exports do not change.
- Fix three bugs in the editor UI. A stray `}` after the loading animation made the browser drop the `.error` rule, so the error toast had no style. Now the toast shows its style again. When `session`, `plugins`, `pluginOptions`, `renderer`, `assets` or `limits` changed, the editor made a new session but did not activate the active tool on it. With crop active, the stage then showed the cropped image instead of the whole image. Now the active tool activates again on the new session. The filter thumbnails were cached by the edit log only. A new image with the same log showed the thumbnails of the previous image. Now the cache key includes the loaded source, so every load gets new thumbnails.
- The frame panel keeps the alpha of a `#rrggbbaa` palette entry or default colour. With `enforce` and a `palette`, the panel shows only the swatches and no free colour input.
- Fix shared tool state between two editors on one page. The built-in tools kept their transient state in the module, so a selection, a drag, a crop that settles or a mode pick in one `<sealpixel-editor>` changed the other. Each editor now has its own tool state. One editor works as before.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.22
  - @sealpixel/plugins@1.0.0-rc.22

## 1.0.0-rc.21

### Patch Changes

- @sealpixel/core@1.0.0-rc.21
  - @sealpixel/plugins@1.0.0-rc.21

## 1.0.0-rc.20

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.20
  - @sealpixel/plugins@1.0.0-rc.20

## 1.0.0-rc.19

### Patch Changes

- ui: the icon chip in a tool button follows `--sealpixel-radius-sm` instead of a fixed 8px. The default theme keeps its look. Nocturne, studio, minimal and high-contrast round the chip with their own small radius now, as they do every other small control. A `sealpixel-editor::part(tool)` rule that sets the token rounds the chip with the button, which is what the pill-buttons example in the docs and the demo does; its earlier `::part(button)` rule changed nothing, because the nav buttons wear `--sealpixel-radius-pill` in every theme.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.19
  - @sealpixel/plugins@1.0.0-rc.19

## 1.0.0-rc.18

### Patch Changes

- crop: the rotation slider straightens within ±45° instead of ±180°; the ±90° buttons own the quarter turns, so the dial's whole width is a quarter of a turn and a drag moves a quarter as far per pixel. The slider keeps its straightening through a quarter turn, and at exactly ±45° it stays at the end it was put on. The stage eases a rotation hint into its angle, so a key press or a drag turns the picture instead of snapping it; the eased turn stops under `prefers-reduced-motion`. On every dial an arrow key now moves a hundredth of the range and Shift a tenth, each rounded to the step, instead of one step and ten; a key emits `slide` at once and `commit` once the keys have rested for 250 ms, so a held key moves the preview and writes one op, like a drag. Losing focus commits at once. A click on a dial now leaves the keyboard on it: the click's default focus move to the editor no longer undoes the focus the dial gives its input. A click that moves nothing no longer writes an op. The crop plugin's description of the `rotation` option names the slider's range.
- ui: `--sealpixel-font-size` now sizes every text in the editor. The token sat on each component's host, but the toolbar labels, the dial and stepper labels and values, the nav status, the panel fields, hints and inputs, the zoom badge, the toast and the error banner each set a fixed pixel size and did not follow it. They are multiples of the token now, with the same sizes at the default of 14px.
- @sealpixel/plugins@1.0.0-rc.18

## 1.0.0-rc.17

### Patch Changes

- editor: loading a source shows the Sealpixel mark with its inner square breathing, in the muted foreground colour, in place of the bare "Loading image" text, and the first preview fades in over the stage instead of cutting in; the fade sits on the `viewport` part. Both stop under `prefers-reduced-motion`. The `empty` part keeps its name and its `role="status"`.

## 1.0.0-rc.16

### Patch Changes

- editor: the selected redaction region, annotation shape and sticker can be worked from the keyboard. Every element on the stage is a focusable button, labelled by kind and number: Tab reaches it and selects it, the arrow keys move it by one screen pixel (ten with Shift) and write one update when the key is released, Delete or Backspace removes it, and Escape deselects it or drops a shape that is being drawn. A drawn or added element takes focus, so the keys work on it at once. After a deletion focus moves to a neighbouring element, or to the editor when none is left; an element that leaves while focused, through undo or the trash button, hands focus to the editor as well. `show-history="none"` still turns off only undo and redo. The rotate knob of a selected region or shape now carries the slider value attributes its role requires.

## 1.0.0-rc.15

### Patch Changes

- Source maps now carry the sources inline (`sourcesContent`), and the packages ship no declaration maps. Before, both pointed to `src/` files that the packages do not ship, so debuggers and "Go to Definition" hit a missing file.
- README: `@sealpixel/element` bundles the default first-party plugins, not every one. `allPlugins` adds sticker, watermark and assist.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.15
  - @sealpixel/plugins@1.0.0-rc.15

## 1.0.0-rc.13

### Minor Changes

- ui: `<sealpixel-editor>` no longer renders on a server.
  
  - Breaking: the `server` property and the `server-endpoint` attribute are removed. Download no longer falls back to a server render.
  - Above `limits.maxClientMegapixels` the Export and Download buttons stay disabled, because the browser does not hold the full resolution. Render the original outside the browser with `@sealpixel/render`, from the log that `getEditLog()` returns.

### Patch Changes

- "Working copy" replaces "proxy" as the name of the downscaled image that the editor previews on. There are no aliases and no deprecated names.
  
  - Breaking: the session option `proxy.maxSide` is now `workingCopy.maxSide`.
  - Breaking: the renderer option `proxyMaxSide` (`InlineRenderer`, `RendererCore`, `startSealpixelWorker`) is now `workingCopyMaxSide`.
  - Breaking: `Renderer.loadProxy` and `loadProxyEncoded` are now `loadWorkingCopy` and `loadWorkingCopyEncoded`. The worker protocol messages have the same new names.
  - Breaking: `LoadedSource.proxy` is now `LoadedSource.workingCopy`, and the render and geometry target `'proxy'` is now `'workingCopy'`.
  - Breaking: the render plan field `proxyScale` is now `bufferScale`. It is the ratio of the buffer to the logical source, and it is 1 for a render of the original. A plan with `proxyScale` is rejected as an unknown field. Rendered output does not change.
  - Breaking: the WebAssembly export `resizeProxy` is now `resizeWorkingCopy`.
  - Element, UI and plugin package descriptions and comments use the new term.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.13
  - @sealpixel/plugins@1.0.0-rc.13

## 1.0.0-rc.12

### Minor Changes

- redact: a `mosaic` mode that never reads the pixels it covers. Each cell takes its colour from the pixels around the region and a brightness variation from its grid position, and every pixel the region touches is covered in full. `pixelate` and `blur` compute their result from the covered pixels and stay unchanged. The redact plugin moves to version 2. Logs written by version 1 read unchanged.

### Patch Changes

- annotate: `annotate.reorder` with a repeated id keeps the shape once, at its first place. It drew the shape twice before. With `enforce`, `fill: false` and the `palette` also cover the fill of a path and the background of a text, and `configure()` rejects a `defaultStroke` outside `widthRange` or the `palette`. The annotate tool hides the text background control when `fill` is off.
- assist: the tool recovers from an abort, a timeout, a failed model load and a refused accept. Leaving the tool during a detection no longer leaves the panel in "loading" or "detecting": a later selection runs again. `timeoutMs` now also bounds loading the runtime and the model, and the plate detector passes the signal to the model fetch. A failed or abandoned model load is not cached: the next detection tries again. An accept that the redact options refuse dispatches nothing, keeps the proposal open and shows the reason in the panel (`assist.refused`, in every shipped locale).
- toolbar: long tool labels truncate with an ellipsis instead of widening the bar. The vertical rail no longer scrolls sideways, and each button carries its full label as a tooltip. `--sealpixel-toolbar-label-max` (default 88px) caps a button in the horizontal bar.
- editor: a move in the DOM (an append into another parent, a portal, a keyed reorder) keeps the session, the edit history and the stage gestures. An editor that stays out of the document loads its source again with its edit log when it is connected again. `null` for `editLog` or `defaultEditLog` means no saved log. A `dictionary` is merged over the shipped locale, so it changes only the strings it names. Cmd/Ctrl+Z inside a panel text field undoes the typing, not the edit log. Linked resize keeps the aspect of the output after crop and turn, and its fields rest on that size. The crop tool shows the image without the resize, so a `cover` or `fill` resize no longer moves the gizmo off the image. New text uses the first configured font, `defaultText` and a size inside `sizeRange`.
- editor: a `src` that a newer `src` replaces before it loads no longer fires `sealpixel:error`. The newer load reports its own outcome.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.12
  - @sealpixel/plugins@1.0.0-rc.12

## 1.0.0-rc.11

### Minor Changes

- `<sealpixel-editor>` takes `limits` (`{ maxClientMegapixels, maxClientBytes }`, JSON in the attribute), and the Vue and Svelte wrappers take it as a prop. Before, the client limits were only reachable through `createEditorSession`, so an image above 16 megapixels was never resident in the element, and Export stayed disabled without a server.
  
  The session's `limits.maxClientMegapixels` now reaches the renderer with every load. `Renderer.load` takes `RendererLoadOptions` as a third argument, the worker protocol carries it, and `RendererCore` uses its own `maxClientMegapixels` only when a load names none. Before, a `WorkerRenderer` kept the limit its worker was started with, so the session option changed the proxy strategy but not whether the full image stayed resident.

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.11
  - @sealpixel/plugins@1.0.0-rc.11

## 1.0.0-rc.10

### Minor Changes

- A selected annotation can be resized and turned after it is drawn. A rect, an ellipse and a text carry an optional `rotation` in radians, clockwise about the rect centre; the kernel turns the shape and its text about that centre. A line and an arrow move by their ends; a freeform path scales and turns through its points. The annotate option `transform` (default on) offers the handles; with `enforce`, a turned shape is rejected when it is off.
- A selected redaction can be resized and turned after it is drawn: eight handles on its edges and corners, one below to turn it about its centre, with a snap at every quarter turn. A resized rectangle stays a `rect`; a turned one is written as a four-point `path`, which every renderer already understands, so the edit log, the server and the parity of the render are untouched. A freeform path resizes and turns through its points. The redact option `transform` (default on) offers the handles; it shapes the UI only.

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.10
  - @sealpixel/plugins@1.0.0-rc.10

## 1.0.0-rc.9

### Patch Changes

- The crop option `outside` decides what the frame may do at the edge of a rotated image, where the bounding box is larger than the picture. The default `forbid` keeps the frame on the picture: a handle drag stops at the turned image's edge and slides along it, and a rotation shrinks the frame where it must. `allow` lets the frame reach the box, where `fill` paints. UI only; the log carries `rect` and `rotation` either way.
- The crop tool leaves the settled view when a panel change begins — from the first movement of the rotation slider, and on a 90° step, a flip or an aspect ratio — so the surroundings appear, dimmed, and show what swings into the frame while it is being aimed. It settles onto the result again once the change rests, as it does after a handle drag. Before, only the scrim came back, over a stage that was still clipped to the crop.
  
  Releasing the rotation slider no longer flashes the unrotated picture: the hint stays until the render with the new rotation lands, and the stage gives the hint the scale its own fit will apply to the rotated bounding box, so the render lands where the hint already is. `UiToolContext.hint` accepts `rotate` in radians for this.
  
  A change of angle no longer grows the crop. The crop rect is normalised to the rotated bounding box, so an untouched rect covered more pixels the further the image was turned, and one at the box's edge took in empty area. The slider now keeps the frame where it is at its size in pixels and shrinks it into the turned image where it must; the 90° buttons turn the crop with the image. The log still gets a plain `crop.set`.
- @sealpixel/plugins@1.0.0-rc.9

## 1.0.0-rc.8

### Minor Changes

- Assisted redaction. A new `assist` plugin, published and supported like sticker and watermark but not in `defaultPlugins`: a host adds `assistPlugin` to `plugins` and installs a tool with a detector, `editor.tools = { assist: createAssistTool(detector) }`. It declares no operations and does no kernel work, so `createDefaultRenderer` ignores it when deciding whether the bundled worker applies — `[...defaultPlugins, assistPlugin]` still renders in the worker. The detector proposes regions on the unedited proxy; the person accepts or rejects them on the stage; an accepted proposal becomes an ordinary `redact.add` with the redact defaults, indistinguishable from a hand-drawn one. Suggestions never enter the edit log. Options: `run` (select, load or manual), `timeoutMs`, `classes`, `minScore`, `maxSuggestions`, `model` (with `inputSize`), `wasmPaths`, `padding`, `mode`, `amount`, `acceptAbove`, `badge`, `showScore`, `adjust`, `bulk`.
  
  `@sealpixel/plugin-assist/plates` is a licence-plate detector on onnxruntime-web, which is an optional peer dependency: the runtime is imported and the model fetched on the first detection, in a worker. The host serves the model and the runtime's `.wasm` files and pins the model by sha256. The SDK ships no weights.
  
  `UiTool` gains two optional members: `onSource(ctx)`, called once for every tool when a new source has loaded, and `badge(ctx)`, a count shown as a bubble on the toolbar button. `<sealpixel-toolbar>` gains a `badges` property and a `badge` part.

### Patch Changes

- Updated dependencies
  - @sealpixel/plugins@1.0.0-rc.8

## 1.0.0-rc.7

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.7
  - @sealpixel/plugins@1.0.0-rc.7

## 1.0.0-rc.5

### Patch Changes

- Crop: an undo or a redo now changes what the stage shows. The settled view — the preview clipped to the crop, the gizmo faded out — lived only in the tool's own state, so a crop that changed without passing through the tool left the stage clipped to the crop that had just been undone.

## 1.0.0-rc.4

### Patch Changes

- The settings bar takes the height its content needs when the configured height is too small.

  `line-height` is inherited, so it crosses the shadow boundary and the host
  page decides how tall the panel's controls are. On a page with generous
  typography — a landing page, a docs site — crop, finetune and annotate each
  needed more than the 112px default, and WebKit lays these controls taller than
  Blink does, so it showed up there first, on a phone.

  Nothing scrolled. A fixed-height wrapping flex container has no scrollable
  cross-axis overflow, so `overflow: auto` never produced a scrollbar and the
  sticky choice row, which pins itself inside the scrollport, was dragged up over
  the settings: the colour swatch half covered, the fill toggle hidden behind the
  shapes.

  The height is measured after each render and the bar grows to fit, still capped
  by `34cqh` so a busy tool cannot take the stage. A bar whose content fits keeps
  the configured height, so moving between tools does not resize the stage.

## 1.0.0-rc.3

### Patch Changes

- The settings bar takes no height when the open tool has nothing to put in it.

  A tool renders its own structure, and a structure can hold nothing: crop with
  `rotation`, `flip` and `reset` off and one enforced aspect emits two empty
  wrappers. The bar is a fixed height on purpose, so that reserved an empty
  bordered surface and took the same height off the stage — with
  `--sealpixel-panel-size: 240px` that was 240 px of nothing against a 178 px
  stage, and the image rendered at 10 percent of its size.

  The bar is read after each render and collapses when it holds neither a
  control nor a word. Nothing changes for a tool that has settings.

## 1.0.0-rc.2

### Patch Changes

- Light theme accent contrast (@sealpixel/ui).

  The light theme shipped an accent of #d9481f on white, which is 4.29:1 and
  below the 4.5:1 that AA requires. It affected the primary Download button and
  every label drawn in the accent; the active tool label was worse at 4.35:1,
  because accent-soft warms the ground beneath it.

  The accent is now #c2410c (5.18:1) and accent-soft drops to 0.08 alpha, which
  brings the active label to 4.62:1 with the tint still visible. Anyone shipping
  the editor in light mode gets a conforming contrast ratio without changing
  anything on their side.

  Every package moves together because they are linked; only @sealpixel/ui
  changed.

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.2
  - @sealpixel/plugins@1.0.0-rc.2

## 1.0.0-rc.1

### Patch Changes

- Republish as 1.0.0-rc.1: the rc.0 packages are not installable.

  Their dependencies went to the registry carrying pnpm's `workspace:*`
  protocol, so `npm install` fails with EUNSUPPORTEDPROTOCOL. 19 of the 24 are
  affected, in `dependencies` or `peerDependencies`. The cause was publishing
  with `npm publish`, which writes the manifest verbatim, instead of
  `pnpm publish`, which resolves the protocol to the concrete version. A
  published version cannot be replaced and unpublishing would lock each name
  for 24 hours without freeing the number, so rc.0 is superseded and
  deprecated rather than removed.

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.1
  - @sealpixel/plugins@1.0.0-rc.1

## 1.0.0-rc.0

### Major Changes

- Sealpixel 1.0.0. One edit log, one Rust core compiled to WebAssembly, the same image in every browser and on Node, Deno, Bun and AWS Lambda, verified by hash. Ten first-party plugins with options, a plugin SDK with JavaScript and WebAssembly kernels, a themeable Web Components UI, wrappers for React, Vue, Svelte and Astro, and a server handler with S3 and job caching. Published under the Business Source License 1.1.

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.0
  - @sealpixel/plugins@1.0.0-rc.0
