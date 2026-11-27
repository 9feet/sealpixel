# C2PA, explained for developers

C2PA is the open standard behind Content Credentials: a signed record inside an image that says where the image came from and what was done to it. A viewer reads the record, checks the signature and shows the history. This page explains the parts that a developer meets, where Sealpixel fits, and the four ways from an edit log to a signed file. The reference pages are [C2PA manifest definition](../render/c2pa) and [Sign with your key](../render/c2pa-sign).

The one sentence to keep: **Sealpixel writes what happened to the pixels. Your product signs it with its own key.** Sealpixel never holds a key and is not the claim generator.

## What is in a signed file

A signed file carries a manifest store beside the pixels. The store is a JUMBF box in the file: in APP11 segments of a JPEG, in a `caBX` chunk of a PNG. The box holds one manifest per signing. A manifest has three parts. The assertions are the facts. The claim lists the assertions by hash. The signature covers the claim.

<figure class="diagram">
<svg viewBox="0 0 680 400" role="img" aria-labelledby="c2pa-anatomy-title c2pa-anatomy-desc">
<title id="c2pa-anatomy-title">The parts of a signed file</title>
<desc id="c2pa-anatomy-desc">A signed file holds the pixels and a manifest store. The manifest store holds one manifest. The manifest holds assertions: the actions, the ingredient for the original, and the hard binding over the file. The claim lists the assertions by hash. The signature, with the certificate chain and an optional timestamp, covers the claim. Sealpixel writes the actions assertion. Your product writes the rest and signs.</desc>
<defs><marker id="c2pa-anatomy-head" viewBox="0 0 8 10" refX="8" refY="5" markerWidth="8" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path class="head" d="M0 0L8 5L0 10z"/></marker></defs>
<rect class="zone-host" x="1" y="1" width="678" height="398" rx="14"/>
<text class="zone-label zone-label-host" x="17" y="27">THE SIGNED FILE · signed.jpg</text>
<g>
<rect class="node" x="18" y="52" width="150" height="330" rx="10"/>
<rect class="tile" x="29" y="65" width="34" height="34" rx="8"/>
<g class="icon" transform="translate(36 72)"><rect x="1" y="1" width="18" height="18" rx="2.5"/><path d="M1 14l5-5 4 4 3-3 6 6"/><circle cx="14" cy="6" r="1.5"/></g>
<text class="title" x="75" y="78">Pixels</text>
<text class="sub" x="75" y="95">the render</text>
<text class="caption" x="30" y="130">What the hard</text>
<text class="caption" x="30" y="146">binding hashes:</text>
<text class="caption" x="30" y="162">everything in the</text>
<text class="caption" x="30" y="178">file except the</text>
<text class="caption" x="30" y="194">manifest store</text>
<text class="caption" x="30" y="210">itself.</text>
</g>
<rect class="node" x="190" y="52" width="472" height="330" rx="10"/>
<text class="title" x="204" y="76">Manifest store</text>
<text class="sub" x="314" y="76">one manifest per signing</text>
<rect class="node node-sp" x="204" y="90" width="444" height="280" rx="10"/>
<text class="title" x="218" y="112">Manifest</text>
<text class="sub mono" x="290" y="112">urn:c2pa:…</text>
<g>
<rect class="node" x="218" y="126" width="200" height="160" rx="8"/>
<text class="title" x="230" y="146">Assertions</text>
<text class="sub" x="230" y="162">the facts, each hashed</text>
<rect class="node node-core" x="230" y="172" width="176" height="38" rx="6"/>
<text class="title mono" x="240" y="188">c2pa.actions</text>
<text class="sub" x="240" y="203">from the edit log · Sealpixel</text>
<rect class="node" x="230" y="216" width="176" height="28" rx="6"/>
<text class="title mono" x="240" y="234">c2pa.ingredient</text>
<text class="sub" x="356" y="234">the original</text>
<rect class="node" x="230" y="250" width="176" height="28" rx="6"/>
<text class="title mono" x="240" y="268">c2pa.hash.data</text>
<text class="sub" x="356" y="268">hard binding</text>
</g>
<g>
<rect class="node" x="436" y="126" width="198" height="70" rx="8"/>
<text class="title" x="448" y="146">Claim</text>
<text class="sub" x="448" y="162">lists the assertions by hash,</text>
<text class="sub" x="448" y="177">names the claim generator</text>
</g>
<g>
<rect class="node" x="436" y="216" width="198" height="70" rx="8"/>
<text class="title" x="448" y="236">Signature</text>
<text class="sub" x="448" y="252">COSE over the claim, with your</text>
<text class="sub" x="448" y="267">certificate chain and a timestamp</text>
</g>
<path class="conn" d="M418 160H436" marker-end="url(#c2pa-anatomy-head)"/>
<path class="conn" d="M535 196V216" marker-end="url(#c2pa-anatomy-head)"/>
<path class="leader" d="M168 264H230"/>
<text class="caption" x="218" y="316">Your product is the claim generator: it adds the original as the</text>
<text class="caption" x="218" y="332">ingredient, computes the binding, builds the claim and signs.</text>
<text class="caption" x="218" y="356">Sealpixel contributes the one assertion only it can write.</text>
</svg>
<div class="diagram-legend" aria-hidden="true"><span><i class="legend-sp"></i>Sealpixel</span><span><i class="legend-host"></i>Your product</span></div>
<figcaption>The actions assertion is the part of Sealpixel. The ingredient, the hard binding, the claim and the signature are the parts of the signer.</figcaption>
</figure>

The vocabulary, as the specification uses it:

| Term | What it is |
|---|---|
| Manifest | One signing: assertions, a claim, a signature. A file that was edited and signed twice carries two manifests. The later one names the earlier one as its parent |
| Assertion | One fact, stored as its own box and hashed into the claim. The ones here: `c2pa.actions`, `c2pa.ingredient`, `c2pa.hash.data` |
| Action | One entry in the actions assertion: a label such as `c2pa.cropped`, a `digitalSourceType`, the software agent that did it, and, for an edit of a region, the region in percent of the asset |
| Ingredient | An asset that went into this one. The original is the `parentOf` ingredient. A placed image would be `componentOf`. An ingredient carries the hash of that asset, and its own manifest when it had one |
| Hard binding | The hash of the file without the manifest store. A validator uses it to tell whether the file is the one that was signed. Any byte that is written afterwards breaks it, metadata included. Write metadata first, sign last |
| Claim | The list of the hashes of the assertions, the `claim_generator_info` of the product that signed, and the id of the manifest |
| Claim generator | The product that builds and signs the manifest: your pipeline, your CMS, a conformant publishing tool. Not Sealpixel |
| Signer | A certificate chain and the key behind it. The signature is COSE, with ES256 or another algorithm that the specification allows, and with an optional RFC 3161 timestamp for the time of signing |
| Trust list | The list of certificate authorities that the validator accepts. A certificate outside it validates as a correct signature from an unknown signer |
| Validator | Any reader of the store: c2patool, c2pa-rs, Content Credentials Verify, a viewer in a product. It checks the hashes, the signature and the chain, and it reports a state |

## Where Sealpixel fits

Sealpixel knows one thing that nobody else in the pipeline knows: which operations were applied to the pixels, in which order, and where. The edit log holds them as decisions that a person made. `@sealpixel/c2pa` maps that log to the actions assertion. `@sealpixel/c2pa-sign` does the part of the signer too, when you want it in your own process and not in a separate tool. It still signs with your key, through a function that you supply.

<figure class="diagram">
<svg viewBox="0 0 680 440" role="img" aria-labelledby="c2pa-flow-title c2pa-flow-desc">
<title id="c2pa-flow-title">From the edit log to a signed file</title>
<desc id="c2pa-flow-desc">In the browser, the editor keeps an edit log. On your server, @sealpixel/render renders the original with that log. @sealpixel/c2pa writes the manifest definition from the same log. A signer, c2patool, c2pa-rs or @sealpixel/c2pa-sign, attaches the original as the parent, builds the claim and signs with your key. The signed file goes to your storage. Anyone with a validator reads the manifest. Anyone with the original can also verify the render with sealpixel verify.</desc>
<defs><marker id="c2pa-flow-head" viewBox="0 0 8 10" refX="8" refY="5" markerWidth="8" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path class="head" d="M0 0L8 5L0 10z"/></marker></defs>
<rect class="zone-sp" x="1" y="1" width="150" height="168" rx="14"/>
<text class="zone-label zone-label-sp" x="17" y="27">BROWSER</text>
<rect class="zone-host" x="175" y="1" width="504" height="300" rx="14"/>
<text class="zone-label zone-label-host" x="191" y="27">YOUR SERVER</text>
<rect class="zone-host" x="175" y="322" width="504" height="116" rx="14"/>
<text class="zone-label zone-label-host" x="191" y="348">ANYONE, LATER</text>
<g>
<rect class="node node-sp" x="14" y="50" width="124" height="56" rx="10"/>
<rect class="tile tile-sp" x="25" y="61" width="34" height="34" rx="8"/>
<g class="icon icon-sp" transform="translate(32 68)"><rect x="1" y="2" width="18" height="16" rx="2.5"/><path d="M1 7h18"/></g>
<text class="title" x="71" y="74">Editor</text>
<text class="sub" x="71" y="91">Sealpixel</text>
</g>
<g>
<rect class="node" x="14" y="118" width="124" height="40" rx="10"/>
<text class="title mono" x="26" y="137">edit log</text>
<text class="sub" x="26" y="151">decisions, no pixels</text>
</g>
<path class="conn" d="M76 106V118" marker-end="url(#c2pa-flow-head)"/>
<path class="conn" d="M138 138H214" marker-end="url(#c2pa-flow-head)"/>
<g>
<rect class="node node-core" x="214" y="50" width="160" height="56" rx="10"/>
<g class="icon icon-sp" transform="translate(226 70)"><path d="M10 1l8 4.5v9L10 19l-8-4.5v-9z"/><path d="M2 5.5L10 10l8-4.5M10 10v9"/></g>
<text class="title" x="254" y="74">@sealpixel/render</text>
<text class="sub" x="254" y="91">original + log → file</text>
</g>
<g>
<rect class="node node-core" x="214" y="118" width="160" height="56" rx="10"/>
<g class="icon icon-sp" transform="translate(226 138)"><path d="M3 3h14M3 8h14M3 13h9M3 18h6"/></g>
<text class="title" x="254" y="142">@sealpixel/c2pa</text>
<text class="sub" x="254" y="159">log → definition</text>
</g>
<g>
<rect class="node" x="214" y="186" width="160" height="56" rx="10"/>
<rect class="tile" x="225" y="197" width="34" height="34" rx="8"/>
<g class="icon" transform="translate(232 204)"><path d="M4 1h8l5 5v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2z"/><path d="M12 1v5h5"/></g>
<text class="title" x="271" y="210">Original</text>
<text class="sub" x="271" y="227">the parent</text>
</g>
<g>
<rect class="node" x="420" y="92" width="232" height="128" rx="10"/>
<rect class="tile" x="431" y="103" width="34" height="34" rx="8"/>
<g class="icon" transform="translate(438 110)"><rect x="3" y="9" width="14" height="10" rx="2"/><path d="M6 9V6a4 4 0 0 1 8 0v3"/></g>
<text class="title" x="477" y="116">Signer</text>
<text class="sub" x="477" y="133">the claim generator</text>
<text class="sub" x="431" y="160">c2patool, c2pa-rs, or</text>
<text class="sub mono" x="431" y="176">@sealpixel/c2pa-sign</text>
<text class="sub" x="431" y="196">adds the parent, builds the claim,</text>
<text class="sub" x="431" y="211">signs with your key</text>
</g>
<path class="conn" d="M374 78H396a12 12 0 0 1 12 12V98a12 12 0 0 0 12 12" marker-end="url(#c2pa-flow-head)"/>
<path class="conn" d="M374 146H420" marker-end="url(#c2pa-flow-head)"/>
<path class="conn" d="M374 214H420" marker-end="url(#c2pa-flow-head)"/>
<g>
<rect class="node" x="420" y="236" width="232" height="50" rx="10"/>
<rect class="tile" x="431" y="244" width="34" height="34" rx="8"/>
<g class="icon" transform="translate(438 251)"><ellipse cx="10" cy="4" rx="8" ry="3"/><path d="M2 4v12c0 1.7 3.6 3 8 3s8-1.3 8-3V4"/><path d="M2 10c0 1.7 3.6 3 8 3s8-1.3 8-3"/></g>
<text class="title" x="477" y="258">Signed file</text>
<text class="sub" x="477" y="275">your storage, your CDN</text>
</g>
<path class="conn" d="M536 220V236" marker-end="url(#c2pa-flow-head)"/>
<g>
<rect class="node" x="420" y="366" width="232" height="56" rx="10"/>
<rect class="tile" x="431" y="377" width="34" height="34" rx="8"/>
<g class="icon" transform="translate(438 384)"><circle cx="10" cy="10" r="8"/><path d="M6 10l3 3 5-6"/></g>
<text class="title" x="477" y="390">Validator</text>
<text class="sub" x="477" y="407">signature, chain, trust list</text>
</g>
<path class="conn" d="M536 286V366" marker-end="url(#c2pa-flow-head)"/>
<g>
<rect class="node node-core" x="191" y="366" width="200" height="56" rx="10"/>
<g class="icon icon-sp" transform="translate(203 386)"><circle cx="10" cy="10" r="8"/><path d="M6 10l3 3 5-6"/></g>
<text class="title mono" x="231" y="390">sealpixel verify</text>
<text class="sub" x="231" y="407">re-renders, compares pixels</text>
</g>
<path class="conn" d="M291 242V366" marker-end="url(#c2pa-flow-head)"/>
<text class="caption" x="302" y="310">with the original and the log</text>
</svg>
<div class="diagram-legend" aria-hidden="true"><span><i class="legend-sp"></i>Sealpixel</span><span><i class="legend-host"></i>Your infrastructure</span></div>
<figcaption>Two Sealpixel packages on your server, one signer of your choice. The key stays in the box of the signer: a KMS, an HSM, a file that you hold.</figcaption>
</figure>

What each party contributes:

| | Sealpixel | Your product |
|---|---|---|
| The actions, with regions in output coordinates | `@sealpixel/c2pa`, from the edit log | |
| The software agent of each action | The version of the renderer, by default | Override with `softwareAgent` |
| `digitalSourceType` | `humanEdits` by default | `digitalSourceTypeByStage` for stages you configured |
| The original as the parent ingredient | | You attach it. The signer adds `c2pa.opened` |
| `claim_generator_info` | | The name and the version of your product |
| The hard binding and the claim | `@sealpixel/c2pa-sign`, if you use it | c2patool or c2pa-rs otherwise |
| The key, the certificate, the timestamp authority | | Yours. The module calls your `sign(bytes)` |
| Conformance | | The Conformance Program evaluates the product that signs |

## Four workflows

Each one ends in the same file. The difference is who runs the signer, and where.

### 1. Render, then sign with c2patool

The free path, and the one to start with. Render on your server, write the definition, and let c2patool sign in a batch step, a CI job or a publishing script.

```ts
import { writeFile } from 'node:fs/promises';
import { manifestDefinition } from '@sealpixel/c2pa';
import { defaultPlugins } from '@sealpixel/plugins';

const result = await renderer.render({ original, editLog, output: { format: 'image/jpeg' } });
const { json } = await manifestDefinition({ log: editLog, plugins: defaultPlugins, title: 'result.jpg' });
await writeFile('result.jpg', result.bytes);
await writeFile('result.c2pa.json', json);
```

```bash
c2patool result.jpg --manifest result.c2pa.json --parent original.jpg --output signed.jpg
c2patool signed.jpg   # the report: actions, ingredient, validation_state
```

c2patool takes the key and the chain from its settings file. The native CLI writes the same definition for a plan with `sealpixel render … --c2pa`. A pipeline without Node works the same way.

### 2. Sign in your own process

The render and the signature in one request, with the key behind a function. `@sealpixel/c2pa-sign` builds the claim and the binding from the definition and calls your signer once per file. This is the path for a render endpoint, a Lambda or a worker that must return a signed file.

```ts
import { manifestDefinition } from '@sealpixel/c2pa';
import { loadC2paSign } from '@sealpixel/c2pa-sign';
import { defaultPlugins } from '@sealpixel/plugins';

const result = await renderer.render({ original, editLog, output: { format: 'image/jpeg' } });
const { definition } = await manifestDefinition({ log: editLog, plugins: defaultPlugins, title: 'result.jpg' });

const c2pa = await loadC2paSign();
const { bytes } = await c2pa.sign({
  image: result.bytes,
  format: 'image/jpeg',
  definition,
  parent: { bytes: original, format: 'image/jpeg', title: 'original.jpg' },
  signer: {
    alg: 'es256',
    certificates: chainPem,
    sign: (data) => kms.sign(data),
    timestampAuthority: 'http://timestamp.digicert.com',
  },
});
```

The [render endpoint of the demo](https://demo.sealpixel.dev/server) runs this path with a test certificate. [Sign with your key](../render/c2pa-sign) has the details: the fields of the signer and the runtime. The package needs the Provenance licence in production. The definition stays free.

### 3. A conformant product signs at publish time

A newsroom CMS, a DAM or a publishing tool that already signs with its own credentials stays the claim generator. It takes the definition as the input of its c2pa-rs `Builder`, adds its `claim_generator_info` and its ingredients, and signs when the asset is published. The render of Sealpixel is the asset. The original is the parent. The actions come from Sealpixel.

```rust
let definition: ManifestDefinition = serde_json::from_str(&json)?;
let mut builder = Builder::from_context(context).with_definition(definition)?;
builder.set_intent(BuilderIntent::Edit);
// parentOf, or the Builder treats the original as a component and adds no c2pa.opened.
let parent = r#"{ "relationship": "parentOf", "title": "original.jpg" }"#;
builder.add_ingredient_from_stream(parent, "image/jpeg", &mut original)?;
builder.sign(&signer, "image/jpeg", &mut rendered, &mut signed)?;
```

Nothing from Sealpixel runs in the signing path of that product. The definition is JSON. This is the path when conformance matters, because the Conformance Program evaluates the product that signs, and that product is yours.

### 4. Later, from a render manifest

A queue renders now and signs later, or signs only what an editor approves. Render with `manifest: true` and keep the [render manifest](../render/verify) beside the file. The signing job verifies the render first. Then it writes the definition from the manifest, so the log, the index and the version of the renderer are the ones that produced the pixels.

```ts
import { manifestDefinitionFor } from '@sealpixel/c2pa';
import { defaultPlugins } from '@sealpixel/plugins';

const report = await renderer.verify({ manifest, original, output });
if (!report.verified) throw new Error('not the render the manifest describes');
const { json, definition } = await manifestDefinitionFor(manifest, { plugins: defaultPlugins, title: 'result.jpg' });
// then path 1 or 3 with json, or path 2 with definition
```

<figure class="diagram">
<svg viewBox="0 0 680 352" role="img" aria-labelledby="c2pa-seq-title c2pa-seq-desc">
<title id="c2pa-seq-title">Workflow 2 as a sequence: a render endpoint that signs in process</title>
<desc id="c2pa-seq-desc">The browser sends the edit log and the id of the original to your API. Your API renders with @sealpixel/render, writes the definition with @sealpixel/c2pa, and calls @sealpixel/c2pa-sign. The module gives the bytes to sign to your KMS and takes the signature back. The API stores the signed file and answers the browser. Later, a validator reads the file.</desc>
<defs><marker id="c2pa-seq-head" viewBox="0 0 8 10" refX="8" refY="5" markerWidth="8" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path class="head" d="M0 0L8 5L0 10z"/></marker></defs>
<g>
<rect class="node node-sp" x="10" y="12" width="120" height="40" rx="10"/>
<text class="title" x="70" y="37" text-anchor="middle">Browser</text>
<rect class="node" x="180" y="12" width="140" height="40" rx="10"/>
<text class="title" x="250" y="37" text-anchor="middle">Your API</text>
<rect class="node node-core" x="370" y="12" width="140" height="40" rx="10"/>
<text class="title" x="440" y="37" text-anchor="middle">Sealpixel packages</text>
<rect class="node" x="560" y="12" width="110" height="40" rx="10"/>
<text class="title" x="615" y="37" text-anchor="middle">Your KMS</text>
</g>
<path class="rail" d="M70 52V340"/>
<path class="rail rail-host" d="M250 52V340"/>
<path class="rail" d="M440 52V340"/>
<path class="rail rail-host" d="M615 52V340"/>
<path class="conn" d="M70 84H250" marker-end="url(#c2pa-seq-head)"/>
<g><rect class="pill" x="96" y="62" width="130" height="18" rx="9"/><text class="pill-text" x="161" y="75">{ log, index, image }</text></g>
<path class="conn" d="M250 124H440" marker-end="url(#c2pa-seq-head)"/>
<text class="caption" x="256" y="116">render(original, log)</text>
<path class="conn" d="M440 158H250" marker-end="url(#c2pa-seq-head)"/>
<text class="caption" x="256" y="150">the file, its hash</text>
<path class="conn" d="M250 196H440" marker-end="url(#c2pa-seq-head)"/>
<text class="caption" x="256" y="188">manifestDefinition(log), then sign(file, definition, parent, signer)</text>
<path class="conn" d="M440 234H615" marker-end="url(#c2pa-seq-head)"/>
<g><rect class="pill" x="466" y="212" width="130" height="18" rx="9"/><text class="pill-text" x="531" y="225">sign(bytes)</text></g>
<path class="conn" d="M615 262H440" marker-end="url(#c2pa-seq-head)"/>
<text class="caption" x="470" y="254">the raw signature</text>
<path class="conn" d="M440 296H250" marker-end="url(#c2pa-seq-head)"/>
<text class="caption" x="256" y="288">the signed file</text>
<path class="conn" d="M250 326H70" marker-end="url(#c2pa-seq-head)"/>
<text class="caption" x="86" y="318">stored, and answered</text>
<g><circle class="step" cx="28" cy="84" r="9"/><text class="step-num" x="28" y="88">1</text></g>
<g><circle class="step" cx="28" cy="124" r="9"/><text class="step-num" x="28" y="128">2</text></g>
<g><circle class="step" cx="28" cy="196" r="9"/><text class="step-num" x="28" y="200">3</text></g>
<g><circle class="step" cx="28" cy="234" r="9"/><text class="step-num" x="28" y="238">4</text></g>
<g><circle class="step" cx="28" cy="326" r="9"/><text class="step-num" x="28" y="330">5</text></g>
</svg>
<figcaption>Step 4 is the only one that touches the key, and it happens in your KMS. The module sees the signature, never the key.</figcaption>
</figure>

## Regions: from the log to the manifest

A redact region in the edit log is in `image` space: 0 to 1 over the source after EXIF orientation. A C2PA region refers to the signed asset, which is the output, in percent. The definition writes it as a polygon. A plain rectangle has four vertices. The crop and the resize sit between the two spaces, and the definition moves every region through them before it writes it. [Regions](../render/c2pa#regions) on the reference page has the rules: rotation, a `cover` resize, a region that the crop removed, and why the shape is never a rectangle. [Coordinate spaces](./coordinate-spaces) has the spaces.

<figure class="diagram">
<svg viewBox="0 0 680 250" role="img" aria-labelledby="c2pa-region-title c2pa-region-desc">
<title id="c2pa-region-title">A redact region through the crop into output percent</title>
<desc id="c2pa-region-desc">On the left, the source in image space with a redact region at x 0.2, y 0.25, width 0.4, height 0.5, and a crop frame. In the middle, the crop keeps a part of the source. On the right, the output at the ratio of the crop: the region is a polygon of four vertices in percent of the output, clipped to the frame.</desc>
<defs><marker id="c2pa-region-head" viewBox="0 0 8 10" refX="8" refY="5" markerWidth="8" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path class="head" d="M0 0L8 5L0 10z"/></marker></defs>
<text class="title" x="20" y="24">1 · The source, image space 0..1</text>
<rect class="node" x="20" y="36" width="200" height="140" rx="4"/>
<rect class="node node-core" x="60" y="71" width="80" height="70" rx="2"/>
<rect class="node node-sp" x="100" y="56" width="110" height="110" rx="2" style="fill:none;stroke-dasharray:4 3"/>
<text class="sub" x="104" y="186">crop frame</text>
<text class="sub mono" x="20" y="206">redact { x: 0.2, y: 0.25, width: 0.4, height: 0.5 }</text>
<path class="conn" d="M226 106H262" marker-end="url(#c2pa-region-head)"/>
<text class="title" x="270" y="24">2 · The crop keeps</text>
<rect class="node" x="270" y="56" width="110" height="110" rx="4"/>
<rect class="node node-core" x="270" y="71" width="40" height="70" rx="2"/>
<text class="sub" x="270" y="186">the part inside the frame</text>
<path class="conn" d="M386 106H422" marker-end="url(#c2pa-region-head)"/>
<text class="title" x="430" y="24">3 · The output, percent</text>
<rect class="node" x="430" y="56" width="110" height="110" rx="4"/>
<rect class="node node-core" x="430" y="71" width="40" height="70" rx="2"/>
<text class="sub mono" x="548" y="88">c2pa.edited</text>
<text class="sub" x="430" y="186">clipped, in percent of the output</text>
<text class="sub mono" x="430" y="206">polygon: (0, 13.6) (36.4, 13.6) (36.4, 77.3) (0, 77.3)</text>
<text class="caption" x="20" y="236">A region the crop cut away entirely writes no region. A rotating crop turns the four corners with it.</text>
</svg>
<figcaption>The numbers on the right apply to this frame. Another frame gives other numbers. A resize that keeps the ratio does not change them. The point: the manifest speaks about the output, so the region is moved before it is written.</figcaption>
</figure>

## Two kinds of proof

C2PA validation and the render verification of Sealpixel answer different questions. A pipeline that needs both runs both.

| | C2PA validation | `sealpixel verify` |
|---|---|---|
| Needs | The signed file | The original and the render manifest. Also the file, when the file is to be checked |
| Proves | The file is the one that was signed, who signed it, when, and what the signer claims was done | These pixels are what this original and this edit log produce with this renderer |
| Does not prove | That the claimed actions really produced the pixels | Who made the file, or whether it changed afterwards beyond the pixels |
| Breaks on | Any byte that is written after signing: a re-encode, metadata, a removed manifest store | A different original, log, plugin set or renderer output |
| Survives | Nothing that is written into the file afterwards. Sign last | A signer or a tagger that writes into the file: pixels identical, bytes differ |
| Reports | `Valid`, `Trusted` when the certificate is on the trust list, `Invalid`, with codes | `VERIFIED` on the CLI. `verified` with every check by name from `renderer.verify()` |

The manifest says what happened. The re-render proves it. A validator shows an unknown signer as a correct signature from a certificate that it does not trust, `signingCredential.untrusted` in c2pa-rs, until the certificate authority is on the trust list that the validator consults. That is the policy of the validator, not a defect of the file. The test certificate of the demo shows it on purpose.

## What Sealpixel does not do

- **Hold a key.** `@sealpixel/c2pa-sign` calls your `sign(bytes)` and takes the signature back. A KMS, an HSM, a subprocess or a file: your choice, your custody.
- **Act as the claim generator.** `claim_generator_info` is the name and the version of your product. The Conformance Program evaluates that product.
- **Sign in the browser.** The browser entry of the signing package exists so that a bundle resolves. A key does not belong in a browser.
- **Read remote manifests.** `read()` of a file that only points at a manifest URL throws `REMOTE_MANIFEST` with the URL. Nothing is fetched.
- **Write `c2pa.redacted` or `c2pa.watermarked` for what it does.** In C2PA those labels mean something else. A redaction is `c2pa.edited` with its region. [The table of actions](../render/c2pa#what-is-in-it) has every label and the reason.

## Pitfalls

- **The first action must be `c2pa.opened` or `c2pa.created`.** The signer adds `c2pa.opened` for the parent. That is why the parent is required. Without a parent, c2pa-rs takes the rendered file for its own original. The file validates, and its provenance is wrong. `@sealpixel/c2pa-sign` refuses to sign without a parent for that reason.
- **A self-signed certificate is refused.** c2pa-rs wants a chain: a CA and a signing certificate under it, with `digitalSignature` and an extended key usage. For tests, make both on the spot. Never commit them.
- **The hash in the response is the hash of the render.** A signed file differs from the render by the manifest store that it carries, so its sha256 is another number. `sealpixel verify` reports that as pixels identical, bytes differ.
- **A re-encode after signing breaks the binding.** CDNs and image proxies that recompress or strip metadata remove or invalidate the manifest. Serve the signed bytes as they are.
- **A reader with an older vocabulary** shows two of the labels as actions without a name. The file validates all the same. The reference page names them.
- **Sign last.** The hard binding covers every byte outside the manifest store. Metadata that is written after signing, by a tagger or a CMS, invalidates it. Write metadata after the render and before the signature. See [Metadata](./metadata).
- **Verify names the certificate, not your product, for a version 2 claim.** c2pa-rs writes claim version 2 by default. The public Verify site reads `claim_generator_info` only from a version 1 claim. Set `claim_version: 1` in the definition when you want your name under "App or device used" there. [Sign with your key](../render/c2pa-sign#what-the-signed-file-holds) shows how.
- **The timestamp authority is a network call per signing.** Without one, the signature carries no trusted time. With one, a slow authority slows every signing. Give it a budget.
