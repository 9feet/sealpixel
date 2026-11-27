/**
 * Lambda entry for the demo: a thin adapter from a Function URL event to the
 * fetch handler in `app.ts`, with the response streamed back.
 *
 * Streaming, because the response carries the rendered file. A buffered
 * Function URL response is capped at 6 MB, which a large render passes. A
 * streamed one may be up to 200 MB. The Function URL must use the invoke mode
 * `RESPONSE_STREAM` (`streaming: true` in `sst.config.ts`).
 */
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { DEFAULT_FONT, defaultPlugins } from '@sealpixel/plugins';
import { createRenderer } from '@sealpixel/render';
import { loadSealpixelWasm } from '@sealpixel/wasm';
// `awslambda` is a global of the Node.js Lambda runtime. It exists only
// inside Lambda. @types/aws-lambda declares it.
import type { LambdaFunctionURLEvent } from 'aws-lambda';
import { createDemoApp } from './app.js';
import { toRequest } from './event.js';
import { DEMO_LIMITS } from './limits.js';
import { createTokenBucket, withSpendCap } from './rate-limit.js';
import { SAMPLES } from './samples.js';
import { createDemoSigning, type DemoSigning, signingCertificateValidTo } from './signing.js';
import { warmUp } from './warm-up.js';

/** A file that `copyFiles` in `sst.config.ts` puts beside the bundle. */
const beside = (name: string) => fileURLToPath(new URL(`./${name}`, import.meta.url));

// The core, loaded once for the manifest definition. The renderer below
// loads from the same file; wasm-bindgen's init returns the instance it has
// once one exists, so the definition and the renders run on one core. A
// failed load is logged: the signing then stays off, and the renderer reports
// its own load per request.
const coreBinary = beside('sealpixel_core_bg.wasm');
const core = await loadSealpixelWasm({ module: coreBinary }).catch((error: unknown) => {
  console.error('the core failed to load at init', error);
  return undefined;
});

// Once per container, so a warm function reuses the registry and the core.
// The renderer loads no asset: the font comes from the bundle directory.
const renderer = createRenderer({
  plugins: defaultPlugins,
  assets: [
    { id: DEFAULT_FONT.id, bytes: new Uint8Array(readFileSync(beside('Roboto-Regular.ttf'))) },
  ],
  // 48 MP and 60 MB, what 3008 MB is sized for. See src/limits.ts.
  limits: DEMO_LIMITS,
  wasm: { module: coreBinary },
});

// The signing key and the chain are SST secrets that sst.config.ts passes
// as environment variables (see the README). Without them the endpoint
// renders, and answers `c2pa: true` with an unsigned file and no
// `x-sealpixel-c2pa` header, so the page can say so. A failed load is logged
// and costs only the signing. The log names the day the certificate expires,
// because every signing fails after it.
async function loadSigning(): Promise<DemoSigning | undefined> {
  const privateKey = process.env['SEALPIXEL_C2PA_KEY'];
  const certificates = process.env['SEALPIXEL_C2PA_CERTIFICATES'];
  if (!privateKey || !certificates || !core) {
    console.log(`c2pa signing is off: ${core ? 'no key' : 'no core'}`);
    return undefined;
  }
  try {
    const tsa = process.env['SEALPIXEL_C2PA_TSA'];
    const signing = await createDemoSigning({
      privateKey,
      certificates,
      plugins: defaultPlugins,
      wasm: core,
      module: beside('sealpixel_c2pa_sign_bg.wasm'),
      ...(tsa ? { timestampAuthority: tsa } : {}),
    });
    const validTo = signingCertificateValidTo(certificates);
    if (validTo.getTime() < Date.now()) {
      console.error(
        `c2pa signing is on. The certificate expired at ${validTo.toISOString()}. Every signing fails until the stage has a new chain.`,
      );
    } else {
      console.log(`c2pa signing is on. The certificate is valid until ${validTo.toISOString()}.`);
    }
    return signing;
  } catch (error) {
    console.error('c2pa signing failed to load', error);
    return undefined;
  }
}

// At module scope, so it runs in the Lambda init phase and not in the first
// request. It compiles the core and gets its hot functions optimised. See
// src/warm-up.ts. A failed warm-up costs only speed, so the container still
// serves: the first request then pays for the compile and the tier-up.
async function runWarmUp(): Promise<void> {
  try {
    const fixture = SAMPLES.get('fixture');
    if (!fixture) throw new Error('the fixture is not in sample-images.json');
    const ms = await warmUp(renderer, defaultPlugins, {
      bytes: new Uint8Array(readFileSync(beside(`samples/${fixture.file}`))),
      width: fixture.width,
      height: fixture.height,
    });
    console.log(`warm-up took ${Math.round(ms)} ms`);
  } catch (error) {
    console.error('warm-up failed', error);
  }
}

// Side by side: the signing module's compile and the warm-up's render share
// the init phase, which Lambda caps at 10 s, instead of adding up.
const [signing] = await Promise.all([loadSigning(), runWarmUp()]);

/**
 * The endpoint is public, so a ceiling on how many renders start is the only
 * thing standing between an unattended caller and the bill. Per container: the
 * effective ceiling is this times the number of warm ones, which reserved
 * concurrency bounds.
 */
const renderBudget = createTokenBucket({
  perMinute: Number(process.env['SEALPIXEL_RENDERS_PER_MINUTE'] ?? 10),
});

// No CORS headers here: the Function URL adds them, and a header set in both
// places arrives twice, which a browser reads as none at all.
// The samples are read per request, not kept: a warm container keeps its
// memory for the render.
const app = withSpendCap(
  createDemoApp({
    renderer,
    readSample: async (file) => new Uint8Array(await readFile(beside(`samples/${file}`))),
    ...(signing ? { signing } : {}),
  }),
  renderBudget,
);

export const handler = awslambda.streamifyResponse<LambdaFunctionURLEvent>(
  async (event, responseStream) => {
    const res = await app(toRequest(event));
    const headers: Record<string, string> = {};
    res.headers.forEach((value, key) => {
      headers[key] = value;
    });
    const out = awslambda.HttpResponseStream.from(responseStream, {
      statusCode: res.status,
      headers,
    });
    await pipeline(Readable.from([new Uint8Array(await res.arrayBuffer())]), out);
  },
);
