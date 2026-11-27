# Example: your own infrastructure

This page sketches one possible setup on AWS: the originals live in S3, the
editor saves the edit log, and a Lambda renders the original when a job
arrives. It is an example of code you write yourself. Sealpixel's part is the
single `renderer.render()` call in the middle. Everything around it, the queue,
the buckets, the permissions and the retries, is yours to shape.

The demo endpoint in the repository,
[`apps/demo/infra`](https://github.com/9feet/sealpixel/tree/main/apps/demo/infra),
runs the same pattern behind a Function URL instead of a queue.

<figure class="diagram">
<svg viewBox="0 0 680 470" role="img" aria-labelledby="infra-title infra-desc">
<title id="infra-title">An example setup: editor, API, queue, Lambda, S3 and CDN</title>
<desc id="infra-desc">The editor in the browser saves the log and its index through your API. Your API puts a job with the original key, the render key, the log and the index on an SQS queue. The queue invokes your Lambda. The Lambda reads the original from originals/ in S3, calls renderer.render, and writes the rendered file to renders/. A CDN serves the rendered file, and your app shows it.</desc>
<defs><marker id="infra-head" viewBox="0 0 8 10" refX="8" refY="5" markerWidth="8" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path class="head" d="M0 0L8 5L0 10z"/></marker></defs>
<rect class="zone-sp" x="1" y="1" width="126" height="190" rx="14"/>
<text class="zone-label zone-label-sp" x="17" y="27">BROWSER</text>
<rect class="zone-host" x="169" y="1" width="510" height="468" rx="14"/>
<text class="zone-label zone-label-host" x="185" y="27">YOUR INFRASTRUCTURE · AWS</text>
<g>
<rect class="node node-sp" x="9" y="70" width="112" height="56" rx="10"/>
<rect class="tile tile-sp" x="20" y="81" width="34" height="34" rx="8"/>
<g class="icon icon-sp" transform="translate(27 88)"><rect x="1" y="2" width="18" height="16" rx="2.5"/><path d="M1 7h18"/></g>
<text class="title" x="66" y="94">Editor</text>
<text class="sub" x="66" y="111">Sealpixel</text>
</g>
<g>
<rect class="node" x="183" y="70" width="104" height="56" rx="10"/>
<rect class="tile" x="194" y="81" width="34" height="34" rx="8"/>
<g class="icon" transform="translate(201 88)"><path d="M7 2C4 2 4 5 4 7s-2 3-2 3 2 1 2 3 0 5 3 5M13 2c3 0 3 3 3 5s2 3 2 3-2 1-2 3 0 5-3 5"/></g>
<text class="title" x="240" y="94">API</text>
<text class="sub" x="240" y="111">stores</text>
</g>
<g>
<rect class="node" x="323" y="70" width="104" height="56" rx="10"/>
<rect class="tile" x="334" y="81" width="34" height="34" rx="8"/>
<g class="icon" transform="translate(341 88)"><rect x="1" y="2" width="18" height="4" rx="1.5"/><rect x="1" y="8" width="18" height="4" rx="1.5"/><rect x="1" y="14" width="18" height="4" rx="1.5"/></g>
<text class="title" x="380" y="94">Queue</text>
<text class="sub" x="380" y="111">SQS</text>
</g>
<g>
<rect class="node" x="465" y="46" width="202" height="164" rx="12"/>
<g class="icon" transform="translate(479 58)"><path d="M3 18l5-10L5 2h3l9 16h-3l-4.5-8L6 18z"/></g>
<text class="title" x="507" y="72">Your Lambda</text>
<text class="sub" x="507" y="89">Node 24 · arm64</text>
</g>
<g>
<rect class="node node-core" x="477" y="112" width="178" height="56" rx="10"/>
<g class="icon icon-sp" transform="translate(489 130)"><path d="M10 1l8 4.5v9L10 19l-8-4.5v-9z"/><path d="M2 5.5L10 10l8-4.5M10 10v9"/></g>
<text class="title mono" x="517" y="136">renderer.render()</text>
<text class="sub" x="517" y="153">@sealpixel/render</text>
</g>
<text class="caption" x="566" y="194" text-anchor="middle">bytes, hash, size</text>
<path class="conn" d="M121 98H183" marker-end="url(#infra-head)"/>
<circle class="step" cx="148" cy="98" r="11"/><text class="step-num" x="148" y="102.3">1</text>
<text class="caption" x="148" y="144" text-anchor="middle">save</text>
<path class="conn" d="M287 98H323" marker-end="url(#infra-head)"/>
<circle class="step" cx="305" cy="98" r="11"/><text class="step-num" x="305" y="102.3">2</text>
<path class="conn" d="M427 98H465" marker-end="url(#infra-head)"/>
<circle class="step" cx="446" cy="98" r="11"/><text class="step-num" x="446" y="102.3">3</text>
<text class="caption" x="446" y="144" text-anchor="middle">invoke</text>
<path class="leader" d="M305 109V148"/>
<g><rect class="pill" x="182" y="148" width="272" height="24" rx="12"/><text class="pill-text" x="318" y="164">{ originalKey, renderKey, log, index }</text></g>
<path class="conn" d="M520 352V210" marker-end="url(#infra-head)"/>
<circle class="step" cx="520" cy="284" r="11"/><text class="step-num" x="520" y="288.3">4</text>
<text class="caption" x="508" y="280" text-anchor="end">read the</text>
<text class="caption" x="508" y="296" text-anchor="end">original</text>
<path class="conn" d="M606 210V352" marker-end="url(#infra-head)"/>
<circle class="step" cx="606" cy="284" r="11"/><text class="step-num" x="606" y="288.3">5</text>
<text class="caption" x="618" y="280" text-anchor="start">write the</text>
<text class="caption" x="618" y="296" text-anchor="start">render</text>
<g>
<rect class="node" x="465" y="352" width="202" height="56" rx="10"/>
<rect class="tile" x="476" y="363" width="34" height="34" rx="8"/>
<g class="icon" transform="translate(483 370)"><ellipse cx="10" cy="4" rx="8" ry="3"/><path d="M2 4v12c0 1.7 3.6 3 8 3s8-1.3 8-3V4"/><path d="M2 10c0 1.7 3.6 3 8 3s8-1.3 8-3"/></g>
<text class="title" x="522" y="376">S3 bucket</text>
<text class="sub mono" x="522" y="393">originals/ renders/</text>
</g>
<g>
<rect class="node" x="289" y="352" width="134" height="56" rx="10"/>
<rect class="tile" x="300" y="363" width="34" height="34" rx="8"/>
<g class="icon" transform="translate(307 370)"><circle cx="10" cy="10" r="9"/><path d="M1 10h18M10 1c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S7.5 3.6 10 1z"/></g>
<text class="title" x="346" y="376">CDN</text>
<text class="sub mono" x="346" y="393">renders/…</text>
</g>
<path class="conn" d="M465 380H423" marker-end="url(#infra-head)"/>
<circle class="step" cx="444" cy="380" r="11"/><text class="step-num" x="444" y="384.3">6</text>
<text class="caption" x="444" y="416" text-anchor="middle">serve</text>
<path class="conn" d="M289 380H76a12 12 0 0 1-12-12V126" marker-end="url(#infra-head)"/>
<circle class="step" cx="228" cy="380" r="11"/><text class="step-num" x="228" y="384.3">7</text>
<text class="caption" x="228" y="416" text-anchor="middle">the app shows it</text>
</svg>
<div class="diagram-legend" aria-hidden="true"><span><i class="legend-sp"></i>Sealpixel</span><span><i class="legend-host"></i>Your infrastructure</span><span><i class="legend-step"></i>Step</span></div>
<figcaption>The tinted parts are Sealpixel: the editor and the <code>renderer.render()</code> call. The dashed zone is your infrastructure. Nothing in it is required: a job worker, a container or a plain HTTP route can take the Lambda’s place.</figcaption>
</figure>

## The job

The editor hands out the log and the position in it. Your API stores them and
puts a job on the queue. The job only names things. It carries no image bytes:

```json
{
  "originalKey": "originals/2026/IMG_0042.jpg",
  "renderKey": "renders/2026/IMG_0042.jpg",
  "log": { "...": "what getEditLog() returned as log" },
  "index": 3
}
```

An SQS message holds at most 256 KB. A log with many operations or uploaded
assets can be larger. Store the log in your database and send its id instead.

## The handler

A sketch of the Lambda, triggered by the queue:

```ts
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { DEFAULT_FONT, defaultPlugins } from '@sealpixel/plugins';
import { createRenderer } from '@sealpixel/render';
import type { SQSEvent } from 'aws-lambda';

const s3 = new S3Client({});
const bucket = process.env.BUCKET!;
const beside = (file: string) => fileURLToPath(new URL(`./${file}`, import.meta.url));

// Once per container: a warm Lambda reuses the registry, the core and the font.
const renderer = createRenderer({
  plugins: defaultPlugins, // the same list the editor registers
  assets: [{ id: DEFAULT_FONT.id, bytes: new Uint8Array(readFileSync(beside('Roboto-Regular.ttf'))) }],
  limits: { maxMegapixels: 60, maxBytes: 60e6 },
  wasm: { module: beside('sealpixel_core_bg.wasm') },
});

interface RenderJob {
  originalKey: string;
  renderKey: string;
  log: unknown;
  index: number;
}

export async function handler(event: SQSEvent): Promise<void> {
  for (const record of event.Records) {
    const job = JSON.parse(record.body) as RenderJob;
    const object = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: job.originalKey }));
    const original = await object.Body!.transformToByteArray();

    const result = await renderer.render({
      original,
      editLog: job.log,
      upTo: job.index,
      output: { format: 'image/jpeg', quality: 0.9 },
      signal: AbortSignal.timeout(45_000),
    });

    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: job.renderKey,
        Body: result.bytes,
        ContentType: result.mimeType,
        Metadata: { 'sealpixel-hash': result.hash },
      }),
    );
  }
}
```

`render()` throws a `SealpixelError`, and its code tells you what to do
([Errors](./#errors)):

- `SOURCE_MISMATCH`, `INVALID_EDIT_LOG`, `OPTION_VIOLATION` and `UNKNOWN_PLUGIN`
  do not change on a retry. Send the job to a dead-letter queue.
- `TOO_LARGE` means the original is above your limits. Raise the limits and the
  memory together, or refuse the job.
- `BUSY`, `ABORTED` from the signal and failures of your own code, such as an
  S3 error, are worth a retry.

## Deploying it

| Topic | What to do |
|---|---|
| Bundle | Bundle the handler with esbuild for Node 24. Put `sealpixel_core_bg.wasm` and the fonts your logs use next to the bundle, for example with `copyFiles` in SST. [Runtimes](./runtimes) has the details. |
| Memory | `estimateMemoryMB(width, height)` gives the peak for one render. For 48 MP originals, 3008 MB leaves room ([Memory](./memory)). |
| Timeout | Set the function timeout above the signal you pass to `render()`. |
| Concurrency | One container renders one image at a time. Scale with Lambda concurrency, and cap it to cap your cost. |
| Cold start | Render a small image at module scope, so the first job does not pay for compiling and optimising the core. The demo's `src/warm-up.ts` does this. |
| Architecture | The bundle is WebAssembly and data only, so arm64 and x86_64 render the same bytes. arm64 was faster and cheaper for the demo. |
| Permissions | The function needs `s3:GetObject` on `originals/*` and `s3:PutObject` on `renders/*`. The browser needs no access to the bucket. |
| Repeated jobs | The same original and log always give the same bytes and hash. If a job arrives twice, overwriting `renderKey` is harmless. The stored hash lets you skip the second render if you want to. |
