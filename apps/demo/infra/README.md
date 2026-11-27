# Demo render endpoint (SST)

The render endpoint of demo.sealpixel.dev: one Lambda with a Function URL. It
takes an edit log and the id of a sample original, reads that original from its
own package, and streams back the file that `@sealpixel/render` makes of them.
The routing, the request shape, the status codes, the CORS and the spend cap
are demo code. They are not part of Sealpixel.

## Deploy

The deploy is manual. It needs AWS credentials.

```sh
pnpm build                  # the bundle needs dist/ of the workspace packages
cd apps/demo/infra
pnpm run deploy             # fetches the sample, then runs sst deploy --stage demo
```

`pnpm build` comes first, because the function bundles `@sealpixel/render` and
`@sealpixel/plugins`, which resolve to `dist/`, and `copyFiles` takes the
`.wasm` from `packages/wasm/dist`.

The `deploy` script runs `node ../scripts/fetch-sample-images.mjs` before
`sst deploy`. The script downloads the sample of
`apps/demo/sample-images.json` into `apps/demo/public/samples/`, copies the
`/parity` fixture beside it, and checks both files against their sha256.
`copyFiles` takes the files from there. They are not in git. Run the script
yourself before a bare `pnpm exec sst deploy`.

The stack uses SST 4 (`sst` in `package.json`), which brings `@pulumi/aws` 7.
The provider of SST 3, `@pulumi/aws` 6, refuses the runtime `nodejs24.x`.
`pnpm exec sst` runs the version in the lockfile, so no global SST CLI is
necessary.

A stage that SST 3 deployed must migrate its state once, before its first
deploy with SST 4. The migration cannot be undone:

```sh
cd apps/demo/infra
pnpm run diff                        # shows what changes
pnpm exec sst refresh --stage demo   # migrates the state. Do not add --target
pnpm run deploy
```

The deploy prints `url`. Set that address as the repository **variable**
`SEALPIXEL_RENDER_ENDPOINT`. `deploy-demo.yml` reads it as
`vars.SEALPIXEL_RENDER_ENDPOINT` and bakes it into the client bundle as
`PUBLIC_SEALPIXEL_ENDPOINT`. It is not a secret, because the value is public.
It is build-time configuration, so deploy the demo again (run `deploy-demo.yml`)
before the new endpoint takes effect.

`pnpm run diff` shows no changes after a repeated deploy.
`pnpm exec sst remove --stage demo` removes everything again. The app name is
`sealpixel-demo-render`.

## Request and response

`POST /render` with a JSON body:

```json
{ "image": "street", "editLog": { }, "upTo": 2, "output": { "format": "image/jpeg", "quality": 0.9 }, "c2pa": true }
```

`image` is the id of a sample in `apps/demo/sample-images.json`: `street` for
`/server`, or `fixture` for `/parity`. Any other value is 400. The request carries no image bytes: the endpoint reads the file from
`samples/` beside its bundle. `editLog` and `upTo` are the `log` and the `index`
from the editor's `getEditLog()`. `upTo`, `output` and `c2pa` are optional. When the log
has `source.hash`, the renderer checks it against the file. `c2pa: true` asks
for a signed file; see [Signing](#signing).

A 200 response has the rendered file as its body, and these headers:

| Header | Value |
| --- | --- |
| `content-type` | The format of the file |
| `x-sealpixel-hash` | The sha256 of the file |
| `x-sealpixel-width`, `x-sealpixel-height` | The size of the file in pixels |
| `server-timing` | `check`, `decode`, `render`, `encode` and `total`, in ms; `sign` when the file was signed |
| `x-sealpixel-c2pa` | `signed` or `failed`, only when the request asked with `c2pa: true` and the stage holds a key |

Any other status has the JSON body `{ "error": "<code>", "message": "…" }`.
`error` is the `SealpixelError` code, for example `INVALID_REQUEST` (400),
`TOO_LARGE` (413), `SOURCE_MISMATCH` (422), `RATE_LIMITED` (429) or `BUSY`
(503, with a `Retry-After` header).

`src/app.ts` holds this logic. `src/handler.ts` adapts it to Lambda, and the
demo's local Astro route adapts it to `pnpm dev`. Both read the same files.

## Signing

With `c2pa: true` in the request, the endpoint signs the render: the manifest
definition of the edit log from `@sealpixel/c2pa`, the original as the
`parentOf` ingredient, signed into the file by `@sealpixel/c2pa-sign` with the
key of the stage. The response then carries `x-sealpixel-c2pa: signed`, the
`server-timing` gains `sign`, and `x-sealpixel-hash` stays the hash of the
render: the manifest changes the bytes, not the pixels, and `sealpixel verify`
reports that as "pixels identical, bytes differ".

The key is a test certificate, held as two SST secrets of the stage, which
`sst.config.ts` passes to the function as `SEALPIXEL_C2PA_KEY` and
`SEALPIXEL_C2PA_CERTIFICATES`:

```sh
pnpm build                                   # @sealpixel/testing has the helper
cd apps/demo/infra
pnpm run c2pa:chain                          # writes .c2pa/key.pem and .c2pa/chain.pem, git ignores them; valid for 365 days
pnpm exec sst secret set C2paSigningKey --stage demo < .c2pa/key.pem
pnpm exec sst secret set C2paCertificates --stage demo < .c2pa/chain.pem
pnpm run deploy
```

The PEM texts span several lines, which `sst secret set` takes from stdin only;
as an argument it prints its usage and sets nothing.

Lambda caps the environment at 4 KB in all. The ES256 test chain is about
2 KB; an RSA chain would not fit, and would need the secrets linked and read
through `Resource` instead. The secrets have an empty placeholder, so a stage
without them deploys and renders; `c2pa: true` then answers an unsigned file without the header, and the
`/server` page says so. A signing that fails, or runs past `SIGN_TIMEOUT_MS`
(10 s, `src/limits.ts`), is logged and the render goes out unsigned too, with
`x-sealpixel-c2pa: failed`: the render is the answer, the manifest is the
extra. The `/server` page then says that the signing failed, not that the key
is missing. The function logs `c2pa signing is on` or `off` at init.

The signing certificate from `c2pa:chain` is valid for 365 days. c2pa-rs
refuses to sign with a certificate that is not valid at the time of signing,
so every signing fails after that day. The function logs the day at init, and
logs an error there when the day is past. Make a new chain, set the two
secrets again and deploy before then. A validator such as Content Credentials Verify reads the manifest and
reports the signer as unknown, because the test chain is on no trust list.
That is the validator's trust policy, not a defect of the file.

`SEALPIXEL_C2PA_TSA` at deploy time names an RFC 3161 timestamp authority for
the signature's time, for example `http://timestamp.digicert.com`. It is empty
by default: with it, every signed render depends on that authority answering.

`copyFiles` puts `sealpixel_c2pa_sign_bg.wasm` beside the bundle, about 9 MB.
The local Astro route makes a chain with openssl when it starts, so `pnpm dev`
signs too.

## Limits

| Limit | Value | Where it is set |
| --- | --- | --- |
| Request body | 1 MB | `src/limits.ts`. The body is the log only |
| Original, pixels | 48 MP | `src/limits.ts` |
| Original, bytes | 60 MB | `src/limits.ts` |
| Memory | 3008 MB | `sst.config.ts` |
| Architecture | arm64 | `sst.config.ts`. `SEALPIXEL_RENDER_ARCH=x86_64` at deploy time selects x86_64 |
| Render time | 45 s | `src/limits.ts`. The function times out at 60 s |
| Response | 200 MB | The Function URL in the invoke mode `RESPONSE_STREAM` |

The numbers below were measured while the manifest carried a 47.1 MP sample
(8384 × 5612). It is gone; the one sample today is 25.3 MP. The limits stay,
because they describe what the function is sized for, not the sample.

Memory: `estimateMemoryMB` gives about 1390 MB for 48 MP. A local Node process
peaked at 1.3 GB for the 47.1 MP sample, and at 2.0 GB when 45 MP and 47 MP
renders alternate, because the WebAssembly memory keeps its high-water mark.

Time: the 47.1 MP sample took about 2.3 s with finetune, filter, a rotated
crop, a pixelated region and a text label, on one core of an Apple M2 laptop:
0.5 s decode, 1.4 s render and 0.4 s encode (`node scripts/bench-render.mjs`
in the repository root). A Lambda core is slower. The 45 s abort leaves room
for that.

Architecture: see [Architecture](#architecture).

The response is streamed (`streaming: true`, invoke mode `RESPONSE_STREAM`),
because it carries the rendered file. A buffered Function URL response is capped
at 6 MB, which a large render passes. The Function URL caps the request at 6 MB
in both modes, far above the 1 MB this endpoint accepts. The CORS configuration
of the Function URL applies in both invoke modes.

## Architecture

The default is arm64, because nothing in the function depends on the CPU and
arm64 costs less per GB-second. What the function holds:

| Part | What it is |
| --- | --- |
| `bundle.mjs` | JavaScript. It imports only `node:` built-in modules: no `require`, no native addon, no `.node` file |
| `sealpixel_core_bg.wasm` | The core, compiled to WebAssembly. V8 compiles it for the CPU it runs on |
| `sealpixel_c2pa_sign_bg.wasm` | c2pa-rs, compiled to WebAssembly, for the signing |
| `Roboto-Regular.ttf` | Data |
| `samples/` | Data |

So arm64 and x86_64 write the same bytes, and the hash of a render is the same
on both. They differ in speed and in price. To compare them, deploy a second
stage with the other architecture, render each sample with the same log on
both, and compare `server-timing`:

```sh
cd apps/demo/infra
node ../scripts/fetch-sample-images.mjs
SEALPIXEL_RENDER_ARCH=x86_64 pnpm exec sst deploy --stage demo-x86
pnpm exec sst remove --stage demo-x86   # when the comparison is done
```

## Cold start

`src/handler.ts` runs a warm-up render at module scope, so it runs in the
Lambda init phase and not in the first request. `src/warm-up.ts` renders the
120 × 80 `/parity` fixture through the demo pipeline, upscaled to 512 px, into
a JPEG, and renders that JPEG through the pipeline again. The handler logs
`warm-up took N ms`. A failed warm-up is logged, and the container still
serves.

The reason: V8 compiles WebAssembly lazily with its baseline compiler, Liftoff,
and tiers a function up to its optimising compiler, TurboFan, only after the
function has done enough work. Without a warm-up the first request of a
container does that work on the full image.

The measurements: the former 47.1 MP sample with the full demo pipeline
(finetune, filter, a rotated crop, a pixelated region and a text label) to a
JPEG at 0.9. Each row is the median of three fresh Node 22 processes on an
Apple M2. Every render wrote the same bytes. Init is the compile and the
instantiation of the core. Times in ms.

| Variant | Init | Warm-up | 1st check | 1st decode | 1st render | 1st encode | 1st total | 2nd total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| (a) default | 14 | – | 452 | 569 | 2394 | 585 | 4025 | 2552 |
| (b) `--no-liftoff` | 26 | – | 80 | 633 | 1657 | 457 | 2859 | 2536 |
| (c) warm-up, 120 × 80 only | 13 | 31 | 69 | 579 | 1628 | 435 | 2730 | 2539 |
| (c) warm-up, 512 px | 13 | 57 | 67 | 566 | 1491 | 427 | 2579 | 2516 |
| (d) `--no-liftoff` and warm-up, 120 × 80 | 25 | 315 | 68 | 562 | 1502 | 429 | 2592 | 2524 |
| `--no-wasm-dynamic-tiering` | 25 | – | 453 | 572 | 2305 | 561 | 3920 | 2570 |

The 512 px warm-up makes the first render as fast as the second, costs about
60 ms of init on this machine, and needs no V8 flag. The bundled handler, run
with a stub of the streaming runtime, logged a 66 ms warm-up, and its first
request took 2575 ms against 2512 ms for the second (median of three). The warm-up size bounds
the effect: 256 px left the first render about 50 ms slower, 1024 and 2048 px
were no faster than 512 px.

`--no-liftoff` is not used. Node refuses it in `NODE_OPTIONS`
(`node: --no-liftoff is not allowed in NODE_OPTIONS`, exit 9, on Node 22 and
24), so on Lambda it would stop the runtime from starting. With lazy
compilation it also only moves the TurboFan compile into the first call: the
warm-up of (d) took 315 ms, not 31.

On this machine the first decode is as fast as the second in every variant, so
the warm-up does not explain a slow decode. To tell a cold container from a
slow CPU on Lambda, compare the `server-timing` of the first and the second
request of one container, and the two architectures.

## Spend

The endpoint is unauthenticated, so two limits cap what it can spend. Reserved
concurrency of 2 caps how many renders run at once. A token bucket of
`SEALPIXEL_RENDERS_PER_MINUTE` (10) caps how many start, per warm container.
See `src/rate-limit.ts`. The endpoint renders only its own five images.

## CORS

The Function URL sets the CORS headers for `https://demo.sealpixel.dev` and
`http://localhost:4180`, and exposes the four headers above. The handler sets
none. A header set in both places arrives twice, and a browser reads a
duplicated `access-control-allow-origin` as none at all.

## Assets

The renderer loads no font or image. `copyFiles` puts
`sealpixel_core_bg.wasm`, `Roboto-Regular.ttf` and `samples/` beside the
bundle, and the handler passes the wasm and the font to `createRenderer`. A
sticker that a user uploads in the editor stays in the browser, so a log with
one answers `MISSING_ASSET`.

The sample is a CC0 photo from Wikimedia Commons. `sample-images.json` names
the author and the source page, and the fetch script writes `ATTRIBUTION.md`
beside it.

## Type checks

`sst.config.ts` is type-checked by SST itself once `.sst/platform` exists
(`pnpm exec sst install`). The workspace typecheck covers `src/` and `test/`.
