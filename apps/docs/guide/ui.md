---
description: "Set the theme, override the design tokens, pick a locale or add your own strings, and what the editor does for keyboard and screen reader users."
---

# Theming, i18n, accessibility

## Theme

Set `theme="dark" | "light" | "auto"` and override tokens on the element:

```css
sealpixel-editor {
  --sealpixel-color-accent: #d94f8a;
  --sealpixel-radius: 12px;
  --sealpixel-font: 'Inter', system-ui, sans-serif;
  --sealpixel-toolbar-size: 64px;
}
sealpixel-editor::part(nav) { background: transparent; }
```

Parts: `root`, `nav`, `stage`, `panel`, `toolbar`, `undo`, `redo`, `history`, `export`, `download`, `dimensions`, `tool`, `button`, `viewport`, `canvas`, `overlay`, `status`, `toast`, `empty`. All of them are reachable from the host page through nested shadow roots, so `sealpixel-editor::part(export) { display: none }` hides the Export button.

See [Customize the look](/guide/customize) for a live pane that prints the CSS for any combination of these tokens.

While a source loads, the `empty` part shows the Sealpixel mark with its inner square breathing, in the muted foreground colour; the caption under it is the `editor.loading` string. The first preview then fades in over the checker instead of cutting in. Both stop under `prefers-reduced-motion`.

## Locale

```html
<sealpixel-editor locale="de"></sealpixel-editor>
```

Shipped locales (en, de, fr, es, pt, ja) resolve from the `locale` attribute; a region suffix such as `de-AT` falls back to `de`. Pass your own dictionary to add a language or to change single strings:

```ts
import de from '@sealpixel/ui/locales/de';
editor.locale = 'de';
editor.dictionary = { ...de, 'nav.download': 'Speichern' };
```

Dictionaries are flat `{ key: 'text with {placeholders}' }`. A dictionary is merged over the shipped locale for `locale`: its keys replace those strings, and every other string stays in the shipped locale. `editor.dictionary = { 'nav.download': 'Speichern' }` with `locale="de"` therefore changes one label and keeps the rest German; spreading the shipped locale in, as above, gives the same result. For a language that is not shipped, pass every key. Keys that neither the dictionary nor the shipped locale has fall back to English and warn in development.

## Phone layout

The editor switches layouts on its own container width, not on the viewport. Below 768 px the toolbar moves to the bottom, the tool panel sits above it and the stage takes the rest. Nothing to configure: a narrow sidebar or a phone both get this layout. Pinch zooms, drag pans, and a single finger moves crop handles, redaction boxes and annotations. The image never leaves the view: panning stops at the edges, a plain scroll only pans while the image is larger than the stage, and a double tap or the zoom badge fits it again. In the crop tool a tap outside the frame belongs to the crop, so only the zoom badge fits the image there. Switching tools keeps the view steady: when a tool shows the uncropped image, the same source pixels stay where they were, at the same size. Tapping an element selects it and shows a trash handle above it, so nothing needs a list in the panel. Safe-area insets are respected, so the toolbar clears a home indicator.

On a small screen every control counts. `show-history="buttons"` keeps undo and redo but drops the timeline, `show-export="never"` hides Export (see [Download and export](./export#the-two-buttons)).

<PhoneFrame>
  <LiveEditor src="/portrait-1200x1800.jpg" tool="finetune" height="100%" theme="dark" :attrs="{ 'show-history': 'buttons', 'show-export': 'never' }" :options="{ crop: { rotation: false } }" />
  <template #caption>Live editor in a 340 px frame. Drag, pinch, tap.</template>
</PhoneFrame>

Under the hood the host element is a size container (`container-type: inline-size`) and a `ResizeObserver` flips the layout. Tool controls always sit in a bar under the stage; above 48rem only the tool rail moves to the left edge. A panel puts its choice of what to work with on the bottom row, marked `class="choice"`, and the settings for that choice above it. Tools receive `ctx.layout` (`'wide'` or `'narrow'`) and may lay out their panel accordingly; the built-in panels compact themselves into the bar, for example finetune shows one dial with a strip of parameter chips under it and crop offers the aspect ratios in a select. Annotate goes further and shows the controls the selected shape actually has: a rectangle gets a stroke width and a fill, a text box gets a font, size, line height and alignment instead.

A number gets the control its range deserves. A value with a neutral in the middle — the finetune parameters, a rotation — gets the dial, where a scale travelling under a fixed needle shows direction and distance from zero. A magnitude that counts up from a floor — a font size, a line width, a corner radius, a margin — gets a stepper, which reads, types and nudges by one in a fifth of the width. Resize binds its two dimensions with a link: closed, typing either one writes both at the source's ratio and the fit mode steps aside, because nothing is being squeezed.

Crop writes its rectangle to the log when a handle is released. The stage shows the whole image for as long as the crop tool is active, and a mask darkens the part that the crop removes. The view does not change after a release, so the next drag starts from the same picture. The frame has a corner handle at each corner and a bar on each edge. A corner takes a drag on the handle and on the square behind it. An edge takes a drag along its whole length. During a drag the handles are hidden and a rule-of-thirds grid shows. Two labels give the size of the crop in source pixels: the width above the frame and the height to its left. The whole image has no labels.

A drag of a handle follows these rules:

| Drag | What it does |
| --- | --- |
| A corner | The opposite corner stays. With a ratio set, the longer pull gives the size. |
| An edge | The opposite edge stays. With a ratio set, the other axis grows equally on both sides. |
| Past the fixed side | The frame turns over. |
| With Shift | A frame with no ratio set keeps the ratio that it has. |
| With Alt | The frame grows and shrinks about its centre. |
| Escape during the drag | The drag stops, and nothing reaches the edit log. |

Shift and Alt act when they change during a drag, without a pointer move. The smallest frame is one screen pixel on a side.

A corner can also turn a ratio from landscape to portrait and back. The pull from the fixed corner sets the orientation: wider than tall gives landscape. This occurs when the editor permits both orientations of the ratio: `aspects` has a free entry, as the default list has, or it has the ratio in both orientations, for example `3:2` and `2:3`. The release then writes the new `aspect` together with the rectangle.

A press outside the frame starts one of three actions:

| Press outside the frame | What it does |
| --- | --- |
| A drag that starts within 100 screen pixels of a corner | The image turns about the centre of the frame. |
| A drag that starts further away | A new frame runs from the press to the pointer. |
| A click on the image, with no drag | The frame becomes the largest frame that the ratio permits. |

A drag with Cmd held on an Apple system, or with Ctrl held on other systems, turns the image from any point, also from a point on the frame. When the crop is the whole image, a drag on the image draws a new frame. A round crop takes no new frame. A press is a click while the pointer moves less than 6 screen pixels, or 12 for a finger. With `rotation: false`, every drag outside the frame draws a frame. A drag outside the frame does not move the view. A wheel or two fingers move it.

A turn keeps the source pixel under the frame centre where it is, and the frame keeps its size. With `outside: 'forbid'`, a frame that no longer fits in the image shrinks about its centre. With `outside: 'allow'`, it shrinks only when the box of the turned image has no room for it. When a turn leaves the image partly out of the view, the view glides back after the turn lands. A turn back gives the size from before the turns, and the whole image at 0°. The rotation slider turns the image in the same way. During a turn by a drag, a grid of straight lines shows and stays still, so a horizon can be put level against it. Escape stops the turn, and nothing reaches the edit log. A tool of your own gets the same pivot from `ctx.hint({ rotate, pivot })`: the stage turns the preview about `pivot`, a point in preview pixels, and keeps that point in place when the render lands.

A new frame follows the ratio that is set. When the editor permits both orientations of the ratio, the direction of the drag gives the orientation, and so does the largest frame from a click: it takes the orientation that gives more area.

On a touch screen, one finger outside the frame does the same as the mouse. A second finger stops that action, and the two fingers zoom and move the view.

The panel of the crop tool has a menu of ratios. A ratio from the menu keeps the centre and the area of the frame, and a frame that then has no room is smaller. The default list has each ratio once. The frame keeps its orientation: `3:2` on a portrait frame gives 2:3, and the menu still shows `3:2`. "Original" is always the ratio of the source, and a ratio that the list has in both orientations is taken as it is written. A button beside the menu, and Shift+X, turn the frame from landscape to portrait and back about its centre. A square has no such button. A quarter turn of the image turns the ratio with the frame.

The last entry of the menu is "Custom". It takes the ratio that the frame has, and two fields then set the ratio as width to height of the frame. A ratio in the edit log that no entry has shows as the custom ratio. The custom ratio is not stored: a new page starts without it.

The custom entry, the orientation button and the two orientations of an entry need a free entry (`value: null`) in `aspects`. A list without a free entry gives its ratios only, each as it is written, and the tool then has no custom entry. With `enforce`, the edit log follows the same rule.

Three number fields show the width and the height of the crop in source pixels and the angle in degrees. They follow a drag and a turn. A typed width or height changes the frame about its centre. With a ratio set, the other side follows. A size larger than the image is cut to the image, and 0 gives the largest frame. An empty field changes nothing. A typed angle turns the image about the centre of the frame, within ±45°. A round crop has no ratio menu and no size fields.

"Reset crop" gives the state of a new image: no rotation, no flip, the ratio from `defaultAspect` and the largest centred frame of that ratio. With no default ratio, that is the whole image. `defaultAspect: -1` is the ratio of the source.

Leaving the crop tool glides the result into place rather than cutting to it — the one tool switch that moves the image, and only when that visit changed the crop. A tool can ask for the same through `ctx.animateNextView()`.

The move starts where the crop frame is: the result first shows on top of the frame, and then it moves to fill the stage.

A change of tool can change what the stage shows, for example from the result to the image before the crop. The new picture needs a render. Until it is there, the stage keeps the overlay and the clip of the tool before, and that overlay takes no pointer and no key. The frame or the shapes of the new tool thus never lie on a picture that they do not fit. Two tools that set the same preview transform show the same view: the stage does not wait for them.

Redact and annotate clip the preview. Their shapes live in image space, so they render the image before crop and resize — but the user still sees the picture they are working on, because the preview is clipped to what the crop keeps. Clipping rather than painting over is what carries the checker through without a seam; a tool asks for it with `ctx.clipPreview(shape)`.

A crop can turn or flip the image. Redact, assist and annotate then show the image before the crop with the same turn and flip, so the picture has the orientation of the result in every tool. The shapes stay in image space, and the edit log does not change. Three rules keep the work on a turned picture natural:

- A new rectangle, ellipse or text box is straight on screen. On a tilted picture it gets the `rotation` that makes it so. After a quarter turn, the sides of a rectangle or an ellipse change places and it has no rotation. Where the annotate options permit no turned shape, a new box is along the image axes.
- The arrow keys move a shape along the screen axes.
- `ctx.stage.toImage` gives preview pixels as before, through the turn.

A tool of your own that shows the image before the crop gets the turn too. `ctx.stage.axis` is the angle that the x axis of the screen has in the preview, and `ctx.stage.vector(dx, dy)` gives a vector on the screen as the vector it is in the preview. Both are neutral when the stage does not turn the preview.

## Accessibility

Every tool is keyboard-operable: the toolbar uses roving tabindex, a dial is a native range input with `aria-valuetext` behind its scale and a stepper a native number field, arrow keys nudge — on a dial by a hundredth of its range (Shift a tenth), on a stepper by one step (Shift ten); a held key on a dial moves the preview and the release writes one update to the edit log, like a drag — status changes announce through an `aria-live` region, and a control is 44 px under a finger (`pointer: coarse`) and 32 px under a mouse, both above the 24 px the WCAG 2.2 target-size rule asks for. Every panel passes an axe scan in Chromium and WebKit in the repository's tests.

The elements on the stage are keyboard-operable too. Every redaction region, annotation shape and sticker is a focusable button, labelled by kind and number. Drawing or adding one gives it focus, and so does pressing it with the pointer.

| Key | On a focused region, shape or sticker |
| --- | --- |
| Tab, Shift+Tab | Focus the next or previous element. Focusing selects it. |
| Enter, Space | Select it. |
| Arrow keys | Move it by one screen pixel. A held key moves the preview; the release writes one update to the edit log, like a pointer drag. |
| Shift+Arrow keys | Move it by ten screen pixels. |
| Delete, Backspace | Remove it. Focus and the selection move to a neighbouring element, or to the editor when none is left. |
| Escape | Deselect it. While a shape is being drawn, Escape drops the shape. |
| ⌘Z / Ctrl+Z, ⌘⇧Z / Ctrl+Y | Undo, redo. `show-history="none"` turns these two off; the others stay on. |

The keyboard can also add an element. In the redact and annotate tools, the image itself is a focusable button. Its label is "Add a region" or "Add a shape". Press Enter or Space on it to add a region or a shape of the current kind. The element is a square on screen at the centre of the part of the image that is in view and that the crop keeps. Its side is a quarter of the shorter side of that part. A text shape is the exception. Its box keeps the top-left corner of the square, but it is at least 30 % of the image width wide and 10 % of the image height high, so it is usually not a square and not centred. A freeform region or path starts as an octagon, and a line or an arrow starts as a diagonal. The new element takes focus, and the keys in the table above then apply. The plugin options apply as they do for a drawn element: `shapes` sets the kinds, `enforce` checks the op, and `transform: false` hides the handles.

The handles of the selected element and the crop gizmo take focus too. Tab moves through them after the elements.

| Key | On a focused handle |
| --- | --- |
| Arrow keys | A resize handle, a line end or a crop handle moves by one screen pixel. The crop frame moves the crop. |
| Shift+Arrow keys | The same, by ten screen pixels. |
| Right, Up / Left, Down | On the turn knob: turn by one degree clockwise or counter-clockwise. With Shift, by 15 degrees. |
| PageUp, PageDown | On the turn knob: turn by 15 degrees. |
| Home, End | On the turn knob: turn to −180° or 180°. |
| Escape | Cancel a held key. Nothing reaches the edit log. |

As with a move, a held key changes the preview, and the release writes one update to the edit log. A step that puts the element outside the image is skipped. The keys do not snap a turn to a quarter turn, so every one-degree step counts. The turn knob shows the angle that the keys set last for the selected element. The edit log does not always keep that angle: a freeform shape has no angle, and a redaction at a quarter turn is stored unturned with its sides swapped. The knob therefore keeps its value through a quarter turn, and Home and End always go to the same angle. When the element changes in another way, for example by a move, the knob shows the angle of the stored element again. For a freeform shape, that angle is 0°. The turn knob is an ARIA slider with `aria-valuenow`, `aria-valuemin`, `aria-valuemax` and `aria-valuetext` in degrees. After a resize or a crop from the keyboard, the `aria-live` region of the editor gives the new size in source pixels.

### Tool keys

A tool can have a key that makes it the active tool, and keys that act while it is active. The built-in crop tool has both.

| Key | Effect |
| --- | --- |
| C | Makes crop the active tool. The editor reads the position of the key, not the letter: on a keyboard layout that is not QWERTY, it is the key at the position of C on a US keyboard. |
| Shift+X | In the crop tool: turns the frame from landscape to portrait and back, where the editor permits both orientations. |
| Enter | In the crop tool: goes back to the tool that was active before. When no tool was active before, the first other tool becomes active. |

These keys work while the focus is inside the editor. The editor does not listen on the page, so a key that the user presses elsewhere on your page does nothing in the editor. A press with a pointer anywhere in the editor moves the focus into it.

The element that has the focus keeps its own keys:

- A text field of one line keeps every key. Enter commits the value and moves the focus to the editor, so a second Enter reaches the tool.
- A text area keeps every key, Enter too.
- A focused button keeps Enter and Space. So does a checkbox, a radio button, a colour input and a file input.
- A menu keeps every key but Enter, because a letter moves its selection.

A click with a pointer does not leave the focus on a button. The focus goes to the editor instead. A focused button therefore means that the keyboard put the focus there, and Enter after work with the pointer reaches the tool, not the button that the user clicked last. This includes the buttons of the toolbar: after a click on a tool, Tab starts from the editor.

A key does nothing while a pointer is down in the editor, so it does not cut a drag off. When a key changes the tool and the focused element goes away with the old tool, the focus moves to the editor.

A tool of your own declares its keys with `hotkey` and `shortcuts`. A key is the [`code`](https://developer.mozilla.org/docs/Web/API/KeyboardEvent/code) of the key, with `Mod+`, `Alt+` and `Shift+` in front, in that order. `Mod` is Cmd or Ctrl. `ctx.leave()` goes back to the tool that was active before.

```ts
import { cropTool, type UiTool } from '@sealpixel/ui';

const crop: UiTool = {
  ...cropTool,
  hotkey: 'KeyK',
  shortcuts: {
    ...cropTool.shortcuts,
    Escape: (ctx) => ctx.leave(),
  },
};
```
