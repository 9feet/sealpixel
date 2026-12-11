# Plugin options

Every first-party plugin can be tuned: which presets a filter offers, which aspect ratios a crop allows, whether a watermark is locked. Options follow two rules:

- They **tune behaviour and constrain edits**. They never carry pixel data. A custom filter is written to the edit log as `preset: 'custom'` with its matrix, stickers and fonts are assets, so a render never depends on options and the parity guarantee holds.
- Constraints are **enforced on both sides when you ask for it**. By default options only shape the tools. Set `enforce: true` on a plugin (or `lock: true` on the watermark) and every edit log that breaks the constraints is rejected with `OPTION_VIOLATION`, even from a modified client. Pass the same options to `createRenderer` on your server for the guarantee to hold; `render()` then throws `OPTION_VIOLATION` for such a log.

With `enforce`, a constraint applies to the state an operation produces, not only to the fields it names. A `resize.set` without `fit` that starts a new target gets `contain`, so `contain` must be in `fits`. With `resize.max`, a target must name both `width` and `height`: with one side, the core derives the other from the aspect ratio of the image as it reaches the resize stage, and that side has no bound. A `frame.set` or a `watermark.set` that starts a new frame or watermark fills the fields that it does not name from built-in values, not from `defaults`. The frame gets `solid`, white, thickness 24 and radius 0. The watermark gets anchor `br`, margin 16, scale 0.2 and opacity 0.6. These values must pass the constraints too. The tools write `defaults` into the operation, so their operations pass. `annotate.fill: false` and the `palette` cover the fill of a path and the background of a text as well as the fill of a rectangle or an ellipse.

Some plugins also check their defaults against their own ranges, so that a new edit passes the checks:

- With `enforce`, `annotate`, `finetune`, `frame` and `watermark` reject a default outside its range. An example is `frame.defaults.thickness` outside `frame.thicknessRange`.
- With `enforce` and a `palette`, `annotate`, `fill` and `frame` reject a default colour outside the palette. `frame.set` then accepts only a colour from the palette.
- `redact` always rejects a `defaultAmount` outside `amountRange`. With `feather: true`, it also rejects a `defaultFeather` outside `featherRange`. With `enforce` and `feather: false`, `defaultFeather` must be 0.
- `filter` does not check `defaultStrength` against `strengthRange`.

## Two ways to configure

Compose plugins yourself with `configure()`:

```ts
import { defaultPlugins, filterPlugin, cropPlugin } from '@sealpixel/plugins';

const plugins = defaultPlugins.map((p) => {
  if (p.id === 'filter')
    return filterPlugin.configure({
      presets: [
        'grayscale',
        'sepia',
        // A 4 × 5 colour matrix: one row each for R, G, B and A, the last column an offset.
        { name: 'brand', label: 'Brand', matrix: [[0.8, 0.1, 0.1, 0, 0.02], [0.05, 0.85, 0.1, 0, 0], [0.1, 0.1, 0.9, 0, 0.05], [0, 0, 0, 1, 0]] },
      ],
      defaultStrength: 0.8,
    });
  if (p.id === 'crop') return cropPlugin.configure({ aspects: [{ label: 'crop.aspect.square', value: 1 }], enforce: true });
  return p;
});
editor.plugins = plugins;
```

Or pass a `pluginOptions` map and let the editor apply it to the default plugins:

::: code-group

```html [Element]
<sealpixel-editor plugin-options='{"filter":{"presets":["grayscale","sepia"]},"crop":{"rotation":false}}'></sealpixel-editor>
```

```tsx [React]
import { SealpixelEditor } from '@sealpixel/react';

<SealpixelEditor src={file} pluginOptions={{ filter: { presets: ['grayscale', 'sepia'] }, crop: { rotation: false } }} />
```

```vue [Vue]
<SealpixelEditor :src="file" :plugin-options="{ filter: { presets: ['grayscale', 'sepia'] }, crop: { rotation: false } }" />
```

```svelte [Svelte]
<SealpixelEditor {src} pluginOptions={{ filter: { presets: ['grayscale', 'sepia'] }, crop: { rotation: false } }} />
```

```astro [Astro]
<SealpixelEditor src="/photo.jpg" pluginOptions={{ filter: { presets: ['grayscale', 'sepia'] }, crop: { rotation: false } }} />
```

```ts [Server]
import { defaultPlugins } from '@sealpixel/plugins';
import { createRenderer } from '@sealpixel/render';

createRenderer({
  plugins: defaultPlugins,
  pluginOptions: { filter: { presets: ['grayscale', 'sepia'] }, crop: { rotation: false } },
});
```

:::

Unknown keys, unknown plugin ids and values outside the schema throw at configuration time. The map wins over a hand-configured plugin with the same id.

A configuration that the plugin would reject later also throws at configuration time, with the key that is wrong:

- A `finetune.ranges` entry must stay inside the op range of its parameter (`gamma` 0.1..10, `exposure` -3..3, the others -1..1). A slider past it writes values that no edit log parser accepts.
- With `enforce`, every default must pass the constraints: `finetune.defaults` only for offered `controls` and inside their ranges, `fill.default` in the `palette`, the watermark defaults (with `anchor` `br`, `scale` 0.2 and `opacity` 0.6 when not set) in `anchors`, `scaleRange` and `opacityRange`, the `annotate.defaultStroke` in `widthRange` and the `palette`, and each `resize.presets` entry inside `max`.

Without this, the editor would dispatch a default operation that its own options reject when an image loads, and the defaults of the other plugins would not apply either.

## Try it

The filter offers two built-in presets and one custom matrix; the crop is square only, without rotation. Edit the JSON below the editor.

<LiveEditor tool="filter" editable :options="{ filter: { presets: ['grayscale', 'sepia', { name: 'brand', label: 'Brand', matrix: [[0.8,0.1,0.1,0,0.02],[0.05,0.85,0.1,0,0],[0.1,0.1,0.9,0,0.05],[0,0,0,1,0]] }], defaultStrength: 0.8, thumbnails: true }, crop: { aspects: [{ label: 'crop.aspect.square', value: 1 }], defaultAspect: 1, enforce: true, rotation: false, flip: false } }" />

## Round avatars

```ts
import { cropPlugin } from '@sealpixel/plugins';

cropPlugin.configure({ shape: 'circle', reset: false, enforce: true });
```

`aspects` is the menu of ratios, in order. An entry with `value: null` is the free rectangle, and `-1` is the ratio of the source. A list with a free entry permits every ratio: the tool also offers a custom ratio and both orientations of each entry, so the default list has `3:2` and not `2:3`. A list without a free entry permits its own ratios only, each in the orientation that it gives, and `enforce` rejects every other ratio. `defaultAspect` is the ratio of a new image and of "Reset crop". It must be one of `aspects`, and `-1` is the ratio of the source. The initial operation writes the ratio and, when the source has another ratio, the largest centred frame of the ratio.

`shape: 'circle'` fixes the aspect to 1, shows a round mask in the crop gizmo and writes `mask: 'circle'` into the crop operation. The core keeps only the inscribed circle with an anti-aliased edge and makes the outside transparent, identically in the browser and on the server; PNG and WebP exports keep the transparency, JPEG flattens onto the background colour. Because the mask lives in the edit log, a saved log renders the same everywhere without knowing the option. `reset: false` removes the "Reset crop" button (and, with `enforce`, rejects `crop.reset`), so a signup flow cannot lose its round shape; with reset allowed, resetting a circle crop restores a full round crop instead of dropping the mask.

The initial operation and the reset of the crop tool write the largest centred square of the source. On a 1200 × 800 source, this is the 800 × 800 square in the middle. An untouched circle crop is thus a circle on every source.

With `enforce`, export and `render()` also check the final crop. They reject a log whose crop has no round mask, for example a log without a crop operation. They also reject a crop rect that is not square in pixels, with a tolerance of 1 px or 1 %. This includes the full rect on a source that is not square, because that rect gives an ellipse.

<LiveEditor tool="crop" src="/portrait-1200x1800.jpg" height="520px" :options="{ crop: { shape: 'circle', rotation: false, flip: false } }" />

## The frame at the edge of a rotated image

```ts
import { cropPlugin } from '@sealpixel/plugins';

cropPlugin.configure({ outside: 'allow' });
```

The crop rectangle lives in the bounding box of the rotated image, which is larger than the image, so at an angle a frame can reach area the image does not cover; `fill` paints it. With the default `outside: 'forbid'` the crop tool keeps the frame on the picture: a handle drag stops at the turned image's edge and slides along it, and a rotation that would carry the frame off the image shrinks it about its centre. `allow` lets the frame reach the box, for a passe-partout or a tilted print on a coloured background. The option shapes the UI only; the log carries `rect` and `rotation` either way, and a host that writes them itself decides for itself.

## Defaults become operations

Options such as `filter.defaultPreset`, `finetune.defaults`, `crop.defaultAspect`, `fill.default` and `watermark.defaults.source` are applied when a source loads with an empty edit log. The editor dispatches the corresponding operations, so the defaults are visible in the log and travel with it. A saved log is never altered.

## Locked watermark

```ts
import { watermarkPlugin } from '@sealpixel/plugins';

watermarkPlugin.configure({
  lock: true,
  defaults: { source: { kind: 'text', text: '© ACME', font: 'font.roboto', color: [1, 1, 1, 1] }, anchor: 'br', opacity: 0.5 },
});
```

With `lock`, the tool shows the watermark as fixed, every `watermark.set` that deviates and every `watermark.clear` is rejected, and export or a server render fail while the watermark is missing or altered. Register the same options on the server for the guarantee to hold.

`anchors`, `text`, `image`, `scaleRange` and `opacityRange` shape the tool. Like the options of the other plugins, they reject operations only with `enforce: true`. The lock applies with or without `enforce`.

## Reference

The [options reference](./options-reference) lists every option with type, default and description, generated from the schemas.

## Third-party plugins

`definePlugin({ options: { schema, defaults, describe }, validate, validateDocument, initialOps })` gives your plugin the same surface. See [Writing a plugin](./writing-a-plugin#options).
