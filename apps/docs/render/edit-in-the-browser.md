# Edit in the browser, render on your server

The user edits in the browser, and your server renders the final image. Sealpixel
covers two parts of this. The editor turns the original into an edit log, and
the renderer turns the original and the log into the file. Everything between
them belongs to your application.

<figure class="diagram">
<svg viewBox="0 0 680 472" role="img" aria-labelledby="render-flow-title render-flow-desc">
<title id="render-flow-title">Edit in the browser, render on your server</title>
<desc id="render-flow-desc">Your application gives the editor the original. The editor decodes it once and previews every edit on a working copy. The editor hands out the log and its index. Your application sends the original and the log to your server, and your server calls the renderer. The renderer checks the original against the log, renders it and returns the file with its hash and size.</desc>
<defs><marker id="render-flow-head" viewBox="0 0 8 10" refX="8" refY="5" markerWidth="8" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path class="head" d="M0 0L8 5L0 10z"/></marker></defs>
<rect class="zone-host" x="1" y="1" width="159" height="470" rx="14"/>
<text class="zone-label zone-label-host" x="17" y="27">YOUR APPLICATION</text>
<g>
<rect class="node" x="11" y="44" width="139" height="52" rx="10"/>
<rect class="tile" x="22" y="53" width="34" height="34" rx="8"/>
<g class="icon" transform="translate(29 60)"><rect x="1" y="2" width="18" height="16" rx="2.5"/><path d="M1 7h18"/></g>
<text class="title" x="68" y="74.5">Your app</text>
</g>
<path class="rail rail-host" d="M80.5 96V454"/>
<rect class="zone-sp" x="174" y="1" width="159" height="470" rx="14"/>
<text class="zone-label zone-label-sp" x="190" y="27">SEALPIXEL EDITOR</text>
<g>
<rect class="node node-sp" x="184" y="44" width="139" height="52" rx="10"/>
<rect class="tile tile-sp" x="195" y="53" width="34" height="34" rx="8"/>
<g class="icon icon-sp" transform="translate(202 60)"><rect x="1" y="2" width="18" height="16" rx="2.5"/><path d="M1 7h18"/></g>
<text class="title" x="241" y="74.5">Editor</text>
</g>
<path class="rail" d="M253.5 96V454"/>
<rect class="zone-host" x="347" y="1" width="159" height="470" rx="14"/>
<text class="zone-label zone-label-host" x="363" y="27">YOUR SERVER</text>
<g>
<rect class="node" x="357" y="44" width="139" height="52" rx="10"/>
<rect class="tile" x="368" y="53" width="34" height="34" rx="8"/>
<g class="icon" transform="translate(375 60)"><path d="M7 2C4 2 4 5 4 7s-2 3-2 3 2 1 2 3 0 5 3 5M13 2c3 0 3 3 3 5s2 3 2 3-2 1-2 3 0 5-3 5"/></g>
<text class="title" x="414" y="74.5">Your server</text>
</g>
<path class="rail rail-host" d="M426.5 96V454"/>
<rect class="zone-sp" x="520" y="1" width="159" height="470" rx="14"/>
<text class="zone-label zone-label-sp" x="536" y="27">@SEALPIXEL/RENDER</text>
<g>
<rect class="node node-sp" x="530" y="44" width="139" height="52" rx="10"/>
<rect class="tile tile-sp" x="541" y="53" width="34" height="34" rx="8"/>
<g class="icon icon-sp" transform="translate(548 60)"><path d="M10 1l8 4.5v9L10 19l-8-4.5v-9z"/><path d="M2 5.5L10 10l8-4.5M10 10v9"/></g>
<text class="title" x="587" y="74.5">Renderer</text>
</g>
<path class="rail" d="M599.5 96V454"/>
<path class="conn" d="M80.5 126H252.5" marker-end="url(#render-flow-head)"/>
<circle class="step" cx="100.5" cy="126" r="11"/><text class="step-num" x="100.5" y="130.3">1</text>
<g><rect class="pill" x="142" y="114" width="72" height="24" rx="12"/><text class="pill-text" x="178" y="130">original</text></g>
<g>
<rect class="node node-core" x="184.5" y="154" width="138" height="68" rx="10"/>
<g class="icon icon-sp" transform="translate(196.5 178)"><rect x="1" y="1" width="18" height="18" rx="2.5"/><rect x="5" y="5" width="10" height="10" rx="1.5"/></g>
<text class="title" x="224.5" y="175.5">Decode once</text>
<text class="sub" x="224.5" y="192.5">edit a</text>
<text class="sub" x="224.5" y="209.5">working copy</text>
</g>
<circle class="step" cx="184.5" cy="154" r="11"/><text class="step-num" x="184.5" y="158.3">2</text>
<path class="conn" d="M253.5 252H81.5" marker-end="url(#render-flow-head)"/>
<circle class="step" cx="233.5" cy="252" r="11"/><text class="step-num" x="233.5" y="256.3">3</text>
<g><rect class="pill" x="100" y="240" width="112" height="24" rx="12"/><text class="pill-text" x="156" y="256">{ log, index }</text></g>
<path class="conn" d="M80.5 298H425.5" marker-end="url(#render-flow-head)"/>
<circle class="step" cx="100.5" cy="298" r="11"/><text class="step-num" x="100.5" y="302.3">4</text>
<g><rect class="pill" x="166.5" y="286" width="196" height="24" rx="12"/><text class="pill-text" x="264.5" y="302">original + { log, index }</text></g>
<path class="conn" d="M426.5 338H598.5" marker-end="url(#render-flow-head)"/>
<circle class="step" cx="446.5" cy="338" r="11"/><text class="step-num" x="446.5" y="342.3">5</text>
<g><rect class="pill" x="486" y="326" width="76" height="24" rx="12"/><text class="pill-text" x="524" y="342">render()</text></g>
<g>
<rect class="node node-core" x="530.5" y="366" width="138" height="52" rx="10"/>
<g class="icon icon-sp" transform="translate(542.5 382)"><path d="M4 1h8l5 5v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2z"/><path d="M6 12l3 3 5-6"/></g>
<text class="title" x="570.5" y="388">Check</text>
<text class="sub" x="570.5" y="405">render, encode</text>
</g>
<circle class="step" cx="530.5" cy="366" r="11"/><text class="step-num" x="530.5" y="370.3">6</text>
<path class="conn" d="M599.5 442H427.5" marker-end="url(#render-flow-head)"/>
<circle class="step" cx="579.5" cy="442" r="11"/><text class="step-num" x="579.5" y="446.3">7</text>
<g><rect class="pill" x="438" y="430" width="128" height="24" rx="12"/><text class="pill-text" x="502" y="446">bytes, hash, size</text></g>
</svg>
<div class="diagram-legend" aria-hidden="true"><span><i class="legend-sp"></i>Sealpixel</span><span><i class="legend-host"></i>Your infrastructure</span><span><i class="legend-step"></i>Step</span></div>
<figcaption>The tinted lanes are Sealpixel: the editor and the renderer. The dashed lanes are your application and your server: how the original reaches the editor, where the log is stored, and how the job reaches your server.</figcaption>
</figure>

## What the editor hands out

The editor takes the original as its `src`. It reads the original once,
computes the size and the sha256 that go into the log, and previews every edit
on a [working copy](../concepts/working-copy). When the user is done, the editor
hands out the log and the position in it:

```ts
const { log, index } = editor.getEditLog();
```

Store both. After an undo, the log still holds the step that the user took
back, and `index` says where the edit stands. The same object resumes the editor
at that step ([Resume editing](../concepts/resume)).

## What the renderer needs

The renderer needs these inputs:

- The original, byte for byte: the file that the editor loaded. A scaled or
  re-encoded copy has another sha256 and another size, and the renderer refuses
  it with `SOURCE_MISMATCH`.
- The log.
- The index, as `upTo`. Without it, a step that the user took back reaches the
  render.
- The bytes of every font and image that the log uses, as `assets`. The
  editor had them in the browser, and the renderer loads none itself. An
  uploaded sticker is in `log.assets`, with its sha256 but without its bytes.
  See [Assets](./#assets).

```ts
const result = await renderer.render({
  original,
  editLog: saved.log,
  upTo: saved.index,
  output: { format: 'image/jpeg', quality: 0.9 },
});
```

Register the same plugins and the same `pluginOptions` as the editor. A plugin
that only the editor has makes the log fail with `UNKNOWN_PLUGIN`.

## What comes back

`result.bytes` is the same file that a browser export of the same log at the
same index produces. `result.hash` is its sha256, so you can compare the two.
`result.width` and `result.height` are the size of the render. Store or return
the file the way your application needs.
