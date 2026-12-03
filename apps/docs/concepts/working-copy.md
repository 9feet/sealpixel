---
description: "The browser edits a downscaled working copy of a large image. Your server renders the original with the same edit log."
---

# The working copy for large images

1. The browser decodes the original once, in WebAssembly, and downscales it to a deterministic working copy. Its longest side is `workingCopy.maxSide` (2048 by default). Up to `limits.maxClientMegapixels` (16 by default) the browser also keeps the full image; above it, the browser keeps only the working copy. An original above `limits.maxClientBytes` (50e6 by default) does not load.
2. Every edit previews on the working copy through the same WASM core.
3. Export or download renders in the browser when the full image is resident.
4. Above the megapixel limit the browser cannot export. `export()` and `download()` fail with `NOT_RESIDENT`, and the element disables its Export and Download buttons. Your application renders the original with [`@sealpixel/render`](../render/) instead.

<figure class="diagram">
<svg viewBox="0 0 680 428" role="img" aria-labelledby="working-copy-title working-copy-desc">
<title id="working-copy-title">Edit on the working copy, render on the original</title>
<desc id="working-copy-desc">The editor reads the original once and builds a working copy of at most 2048 pixels on its long side. Every edit previews on the working copy. Up to limits.maxClientMegapixels, 16 by default, the browser exports at full resolution. Above it, the browser cannot export: your server takes the original and the log, and @sealpixel/render renders the original.</desc>
<defs><marker id="working-copy-head" viewBox="0 0 8 10" refX="8" refY="5" markerWidth="8" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path class="head" d="M0 0L8 5L0 10z"/></marker></defs>
<rect class="zone-sp" x="1" y="1" width="678" height="226" rx="14"/>
<text class="zone-label zone-label-sp" x="17" y="27">EDITOR IN THE BROWSER · SEALPIXEL</text>
<rect class="zone-host" x="1" y="251" width="678" height="176" rx="14"/>
<text class="zone-label zone-label-host" x="17" y="277">YOUR SERVER</text>
<g>
<rect class="node" x="14" y="86" width="124" height="60" rx="10"/>
<rect class="tile" x="25" y="99" width="34" height="34" rx="8"/>
<g class="icon" transform="translate(32 106)"><path d="M4 1h8l5 5v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2z"/><path d="M12 1v5h5"/></g>
<text class="title" x="71" y="112">Original</text>
<text class="sub" x="71" y="129">read once</text>
</g>
<g>
<rect class="node node-sp" x="164" y="86" width="166" height="60" rx="10"/>
<rect class="tile tile-sp" x="175" y="99" width="34" height="34" rx="8"/>
<g class="icon icon-sp" transform="translate(182 106)"><rect x="1" y="1" width="18" height="18" rx="2.5"/><rect x="5" y="5" width="10" height="10" rx="1.5"/></g>
<text class="title" x="221" y="112">Working copy</text>
<text class="sub" x="221" y="129">max. 2048 px</text>
</g>
<g>
<polygon class="node node-sp" points="405,76 455,116 405,156 355,116"/>
<text class="title" x="405" y="112" text-anchor="middle">up to</text>
<text class="title" x="405" y="128" text-anchor="middle">16 MP?</text>
</g>
<text class="sub mono" x="405" y="62" text-anchor="middle">maxClientMegapixels</text>
<g>
<rect class="node node-sp" x="500" y="86" width="166" height="60" rx="10"/>
<rect class="tile tile-sp" x="511" y="99" width="34" height="34" rx="8"/>
<g class="icon icon-sp" transform="translate(518 106)"><path d="M10 2v11M5 8l5 5 5-5M3 18h14"/></g>
<text class="title" x="557" y="112">Browser export</text>
<text class="sub" x="557" y="129">full resolution</text>
</g>
<path class="conn" d="M138 116H164" marker-end="url(#working-copy-head)"/>
<path class="conn" d="M330 116H355" marker-end="url(#working-copy-head)"/>
<path class="conn" d="M455 116H500" marker-end="url(#working-copy-head)"/>
<g><rect class="tag" x="458" y="106" width="32" height="20" rx="10"/><text class="tag-text" x="474" y="120">yes</text></g>
<text class="caption" x="14" y="176" text-anchor="start">Every edit previews on the working copy.</text>
<path class="conn" d="M405 156V194a12 12 0 0 1-12 12H172a12 12 0 0 0-12 12V332" marker-end="url(#working-copy-head)"/>
<g><rect class="tag" x="390" y="168" width="30" height="20" rx="10"/><text class="tag-text" x="405" y="182">no</text></g>
<g>
<rect class="node" x="14" y="332" width="180" height="60" rx="10"/>
<rect class="tile" x="25" y="345" width="34" height="34" rx="8"/>
<g class="icon" transform="translate(32 352)"><path d="M3 3h14M3 8h14M3 13h9M3 18h6"/></g>
<text class="title" x="71" y="358">Original + log</text>
<text class="sub mono" x="71" y="375">{ log, index }</text>
</g>
<g>
<rect class="node node-core" x="224" y="332" width="172" height="60" rx="10"/>
<g class="icon icon-sp" transform="translate(236 352)"><path d="M10 1l8 4.5v9L10 19l-8-4.5v-9z"/><path d="M2 5.5L10 10l8-4.5M10 10v9"/></g>
<text class="title" x="264" y="358">@sealpixel/render</text>
<text class="sub" x="264" y="375">renders the original</text>
</g>
<g>
<rect class="node" x="426" y="332" width="240" height="60" rx="10"/>
<rect class="tile" x="437" y="345" width="34" height="34" rx="8"/>
<g class="icon" transform="translate(444 352)"><ellipse cx="10" cy="4" rx="8" ry="3"/><path d="M2 4v12c0 1.7 3.6 3 8 3s8-1.3 8-3V4"/><path d="M2 10c0 1.7 3.6 3 8 3s8-1.3 8-3"/></g>
<text class="title" x="483" y="358">Rendered file</text>
<text class="sub" x="483" y="375">your response or storage</text>
</g>
<path class="conn" d="M194 362H224" marker-end="url(#working-copy-head)"/>
<path class="conn" d="M396 362H426" marker-end="url(#working-copy-head)"/>
</svg>
<div class="diagram-legend" aria-hidden="true"><span><i class="legend-sp"></i>Sealpixel</span><span><i class="legend-host"></i>Your infrastructure</span></div>
<figcaption>The tinted zone is the editor in the browser. The dashed zone is your server. 16 MP is the default of <code>limits.maxClientMegapixels</code>, and 2048 px is the default of <code>workingCopy.maxSide</code>.</figcaption>
</figure>

The editor builds the working copy itself and never sends the image to a server.

## Above the limit

The edit log describes the full resolution, whatever the browser holds. Take it
from the editor:

```ts
const { log, index } = editor.getEditLog();
```

Send the original and `{ log, index }` to your server in the way your
application works. There, `createRenderer` renders the full resolution with the
same core, and the hash matches a browser export of the same image. The log's
`source.hash` is the sha256 of the original the editor loaded, so the renderer
refuses a different file.

`estimateMemoryMB(width, height)` tells you the memory a render needs. See
[Render on your server](../render/) for the contract, and
[Edit in the browser, render on your server](../render/edit-in-the-browser) for
the whole flow.
