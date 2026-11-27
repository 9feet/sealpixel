# Render on your server

`@sealpixel/render` renders an edit log on the original. It uses the same
WebAssembly core as the browser, so the bytes match a browser export. The
contract is small: the original's bytes and the edit log go in, and the rendered
file comes out.

The package does no routing, no CORS, no storage and no retries. It maps no HTTP
status codes. Put it inside your own route, function or job worker.

```ts
import { createRenderer } from '@sealpixel/render';
import { defaultPlugins } from '@sealpixel/plugins';

// Once per process: builds the plugin registry. The first render loads the core.
const renderer = createRenderer({
  plugins: defaultPlugins, // the same list the editor registers
  limits: { maxMegapixels: 80, maxBytes: 100e6, maxLogBytes: 2e6 },
});

const { log, index } = saved; // what the editor's getEditLog() returned
const result = await renderer.render({
  original, // Uint8Array: the original, byte for byte
  editLog: log,
  upTo: index,
  output: { format: 'image/jpeg', quality: 0.9 },
});
// result: { bytes, stream(), hash, width, height, mimeType, timings }
```

<figure class="diagram">
<svg viewBox="0 0 680 332" role="img" aria-labelledby="render-io-title render-io-desc">
<title id="render-io-title">What goes into @sealpixel/render and what comes out</title>
<desc id="render-io-desc">Your infrastructure passes the original bytes, the edit log with its index, and the fonts and images the log uses. The renderer checks the inputs, decodes the original once, renders the plan and encodes the file. It returns the bytes with their hash and size, and your infrastructure returns or stores them.</desc>
<defs><marker id="render-io-head" viewBox="0 0 8 10" refX="8" refY="5" markerWidth="8" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path class="head" d="M0 0L8 5L0 10z"/></marker></defs>
<rect class="zone-host" x="1" y="1" width="206" height="330" rx="14"/>
<text class="zone-label zone-label-host" x="17" y="27">YOUR INFRASTRUCTURE</text>
<rect class="zone-sp" x="237" y="1" width="206" height="330" rx="14"/>
<text class="zone-label zone-label-sp" x="253" y="27">@SEALPIXEL/RENDER</text>
<rect class="zone-host" x="473" y="1" width="206" height="330" rx="14"/>
<text class="zone-label zone-label-host" x="489" y="27">YOUR INFRASTRUCTURE</text>
<g>
<rect class="node" x="13" y="56" width="182" height="60" rx="10"/>
<rect class="tile" x="24" y="69" width="34" height="34" rx="8"/>
<g class="icon" transform="translate(31 76)"><path d="M4 1h8l5 5v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2z"/><path d="M12 1v5h5"/></g>
<text class="title" x="70" y="82">Original</text>
<text class="sub" x="70" y="99">from your storage</text>
</g>
<g>
<rect class="node" x="13" y="136" width="182" height="60" rx="10"/>
<rect class="tile" x="24" y="149" width="34" height="34" rx="8"/>
<g class="icon" transform="translate(31 156)"><path d="M3 3h14M3 8h14M3 13h9M3 18h6"/></g>
<text class="title" x="70" y="162">Edit log</text>
<text class="sub mono" x="70" y="179">{ log, index }</text>
</g>
<g>
<rect class="node" x="13" y="216" width="182" height="60" rx="10"/>
<rect class="tile" x="24" y="229" width="34" height="34" rx="8"/>
<text class="tile-text" x="41" y="251">Aa</text>
<text class="title" x="70" y="242">Assets</text>
<text class="sub" x="70" y="259">fonts and images</text>
</g>
<path class="conn" d="M195 86H204a12 12 0 0 1 12 12V154a12 12 0 0 0 12 12"/>
<path class="conn" d="M195 246H204a12 12 0 0 0 12-12V178a12 12 0 0 1 12-12"/>
<path class="conn" d="M195 166H250" marker-end="url(#render-io-head)"/>
<rect class="node node-sp" x="250" y="46" width="180" height="266" rx="10"/>
<path class="rail" d="M274 78V274"/>
<circle class="step" cx="274" cy="78" r="11"/><text class="step-num" x="274" y="82.3">1</text>
<text class="title" x="296" y="76">Check</text>
<text class="sub" x="296" y="93">limits, log, hashes</text>
<circle class="step" cx="274" cy="143" r="11"/><text class="step-num" x="274" y="147.3">2</text>
<text class="title" x="296" y="141">Decode</text>
<text class="sub" x="296" y="158">once, in memory</text>
<circle class="step" cx="274" cy="209" r="11"/><text class="step-num" x="274" y="213.3">3</text>
<text class="title" x="296" y="207">Render</text>
<text class="sub" x="296" y="224">the plan of the log</text>
<circle class="step" cx="274" cy="274" r="11"/><text class="step-num" x="274" y="278.3">4</text>
<text class="title" x="296" y="272">Encode</text>
<text class="sub" x="296" y="289">JPEG, PNG or WebP</text>
<path class="conn" d="M430 166H486" marker-end="url(#render-io-head)"/>
<g>
<rect class="node node-sp" x="486" y="136" width="180" height="60" rx="10"/>
<rect class="tile tile-sp" x="497" y="149" width="34" height="34" rx="8"/>
<g class="icon icon-sp" transform="translate(504 156)"><path d="M4 1h8l5 5v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2z"/><path d="M6 12l3 3 5-6"/></g>
<text class="title" x="543" y="162">Rendered file</text>
<text class="sub" x="543" y="179">bytes, hash, size</text>
</g>
<path class="conn" d="M576 196V240" marker-end="url(#render-io-head)"/>
<g>
<rect class="node" x="486" y="240" width="180" height="60" rx="10"/>
<rect class="tile" x="497" y="253" width="34" height="34" rx="8"/>
<g class="icon" transform="translate(504 260)"><ellipse cx="10" cy="4" rx="8" ry="3"/><path d="M2 4v12c0 1.7 3.6 3 8 3s8-1.3 8-3V4"/><path d="M2 10c0 1.7 3.6 3 8 3s8-1.3 8-3"/></g>
<text class="title" x="543" y="266">Your response</text>
<text class="sub" x="543" y="283">or your storage</text>
</g>
</svg>
<div class="diagram-legend" aria-hidden="true"><span><i class="legend-sp"></i>Sealpixel</span><span><i class="legend-host"></i>Your infrastructure</span><span><i class="legend-step"></i>Step</span></div>
<figcaption>The tinted zone is <code>@sealpixel/render</code>. The dashed zones are your infrastructure: where the inputs come from and where the file goes. The numbers are the renderer’s steps, in order.</figcaption>
</figure>

[Edit in the browser, render on your server](./edit-in-the-browser) shows where
the log and the original come from.
[Example: your own infrastructure](./example-infrastructure) sketches one
complete setup around it.

## `createRenderer(options)`

| Option | Default | What it does |
|---|---|---|
| `plugins` | required | The plugins that interpret the log. Register the same list as the editor. |
| `pluginOptions` | none | `{ pluginId: partialOptions }`, applied with `configurePlugins`. Use the same map as the editor, so that the renderer enforces the same constraints. An id that is not in `plugins` throws `INVALID_REQUEST` here. |
| `assets` | none | `[{ id, bytes }]`: fonts and images that every render can use, for example the plugins' fonts. See [Assets](#assets). |
| `limits.maxBytes` | `100e6` | The largest original, in bytes. |
| `limits.maxMegapixels` | `80` | The largest original, in megapixels, read from the file header. |
| `limits.maxLogBytes` | `2e6` | The largest edit log, in UTF-8 bytes of its canonical JSON. |
| `limits.maxAssets` | `1000` | The most entries in the `assets` of one `render()` or `verify()` call. A log declares at most 1000 assets. |
| `limits.maxAssetBytes` | `100e6` | The largest sum of the bytes in the `assets` of one `render()` or `verify()` call. |
| `limits.maxQueuedRenders` | no limit | The most renders that wait for the core, across every renderer of the process. A render above it fails at once with `BUSY`. See [Memory](./memory#concurrent-renders) for a value. |
| `verifySourceHash` | `true` | Compare the sha256 of the original with `log.source.hash`, when the log has one. |
| `wasm` | from `node_modules` | `{ module }`: a path, the bytes or a compiled `WebAssembly.Module` of `sealpixel_core_bg.wasm`. A bundle needs it, see [Runtimes](./runtimes). |

Create the renderer once and keep it. A warm process then reuses the registry,
the loaded core and the sha256 of the assets you passed here.

## `renderer.render(input)`

| Field | Default | What it is |
|---|---|---|
| `original` | required | A `Uint8Array` with the file the editor loaded, byte for byte. A scaled or re-encoded copy has another hash and fails. |
| `editLog` | required | `log` from `getEditLog()`. The renderer treats it as untrusted and parses it. |
| `upTo` | every op | `index` from `getEditLog()`. The render uses `ops[0..upTo)`. Without it, a step that the user took back reaches the render. |
| `output` | `{ format: 'image/png' }` | The format and the encoder options, the same as for a browser export. |
| `assets` | none | `[{ id, bytes }]`: fonts and images of this log only, for example a sticker that the user uploaded. An id here wins over the same id in `createRenderer`. |
| `embedEditLog` | `false` | Write `{ log, index }` into the file's metadata, as `download({ embedEditLog: true })` does. |
| `manifest` | `false` | Also return the render manifest, for [Verify a render](./verify). |
| `signal` | none | An `AbortSignal`. The render stops between steps with `ABORTED`. |

The result:

| Field | What it is |
|---|---|
| `bytes` | The encoded file, a `Uint8Array`. |
| `stream()` | A `ReadableStream<Uint8Array>` over `bytes`, for a `Response` or a stream API. The file is complete before the stream starts, so the stream saves no memory. |
| `hash` | The sha256 of `bytes`, computed in the core. A browser export of the same log at the same index has the same hash. |
| `width`, `height` | The size of the render. |
| `mimeType` | `output.format`. |
| `timings` | Milliseconds for `check`, `decode`, `render`, `encode` and `total`. |
| `manifest` | The render manifest, when `manifest: true` was passed. See [Verify a render](./verify). |

## The checks

`render()` runs these steps in this order. The first step that fails throws, and
nothing after it runs.

1. The size of the original against `limits.maxBytes`.
2. The width and the height from the file header against `limits.maxMegapixels`. No pixel is decoded yet.
3. The size of the edit log against `limits.maxLogBytes`.
4. The number of the request's `assets` against `limits.maxAssets`, and the sum of their bytes against `limits.maxAssetBytes`. The `assets` of `createRenderer` do not count.
5. The parse of the log: its schema, its plugins, and every op against the plugin options.
6. The sha256 of the original against `log.source.hash`, when the log has one and `verifySourceHash` is on.
7. The decode, once. The decoded size must equal `log.source`. The decoded size includes the EXIF orientation, so a portrait photo stored as landscape passes. The render reuses this decode.
8. The final state against the plugin options, for example a locked watermark that must be present.
9. The render and the encode. Each font or image that the render uses must be in `assets`, with the sha256 of its declaration. The output carries the ICC profile of the original and nothing else of its metadata. [Metadata](/concepts/metadata) has the table.

## Errors

Every failure is a `SealpixelError` from `@sealpixel/core`. Its `name` is the
code. Map the codes to your own responses.

| Code | Cause |
|---|---|
| `TOO_LARGE` | The original, its pixel count, the log or the request's assets are above a limit. The core also throws it for a plan whose work or output size is above its own limits ([Security](./security)). |
| `UNSUPPORTED_FORMAT` | The original is not a PNG, a JPEG or a WebP. |
| `DECODE_FAILED` | The original has a valid header but does not decode. |
| `INVALID_REQUEST` | `editLog` is missing, `upTo` is not an integer from 0 to the number of ops, or `output.format` is unknown. |
| `INVALID_EDIT_LOG` | The log does not match the schema. |
| `UNKNOWN_PLUGIN` | The log uses an op of a plugin that is not in `plugins`. |
| `OPTION_VIOLATION` | An op, or the final state, breaks a plugin option. `details` lists the violations. |
| `SOURCE_MISMATCH` | The hash or the size of the original is not the one in the log. Or the bytes of an asset do not have the sha256 of its declaration: then `details.assetId` names the asset. |
| `MISSING_ASSET` | The render needs a font or an image that is not in `assets`. `details.assetId` names it. |
| `ABORTED` | The `signal` was aborted. |
| `BUSY` | `limits.maxQueuedRenders` renders already wait for the core. Send the request again later, for example with HTTP 503 and a `Retry-After` header. |

## Assets

Text, stickers and watermarks need fonts and images. The ops name them by id.
The renderer loads no asset itself: it fetches no URL and reads no file. Pass
the bytes of every asset that a log can use:

- to `createRenderer`, for the assets that every render uses, such as the fonts
  of the plugins,
- to `render()`, for the assets of one log, such as an uploaded sticker.

`assetDeclarations(plugins, editLog?)` lists the assets that a render can need:
`[{ id, sha256, url? }]`. It reads the declarations of the plugins and the
entries of `log.assets`, and it does no I/O. `url` is where the declaration says
the bytes are. Use it to find the bytes, or ignore it.

```ts
import { readFile } from 'node:fs/promises';
import { assetDeclarations, createRenderer } from '@sealpixel/render';
import { defaultPlugins } from '@sealpixel/plugins';

assetDeclarations(defaultPlugins);
// [{ id: 'font.roboto', sha256: '56a4…', url: 'file:///…/Roboto-Regular.ttf' }]

const renderer = createRenderer({
  plugins: defaultPlugins,
  assets: [{ id: 'font.roboto', bytes: await readFile('Roboto-Regular.ttf') }],
});

await renderer.render({
  original,
  editLog: saved.log,
  upTo: saved.index,
  // A sticker the user uploaded: an entry of log.assets.
  assets: [{ id: 'asset.3f2a9c1d0b7e4a51', bytes: await readFile('stickers/3f2a9c1d0b7e4a51.png') }],
});
```

When a declaration carries a sha256, the renderer compares it with the sha256 of
the bytes. A plugin declaration wins over an entry in `log.assets` with the same
id. An asset that the render needs and that is not in `assets` is
`MISSING_ASSET`. The renderer does not look for it anywhere else.

Every render starts with an empty asset table in the core, and the renderer
empties the table again when the render ends, also when it fails. A render
therefore uses only the bytes passed for it, even when an earlier render used
the same id with other bytes. The renders of one process share one core instance, so they
take turns in it: one render at a time decodes, renders and encodes
([Memory](./memory#concurrent-renders)).
