/**
 * The demo's render endpoint for `pnpm dev` and the Node build: a thin adapter
 * around the same fetch handler that the Lambda runs (`infra/src/app.ts`).
 *
 * `astro.config.mjs` injects it at `/api/render` only with the Node adapter.
 * The static build that demo.sealpixel.dev serves has no server, and there the
 * pages use `PUBLIC_SEALPIXEL_ENDPOINT` instead.
 */
// `?inline`: Vite puts the bytes into the server bundle as a data URL. A path
// next to the plugin's module does not survive the bundling.
import { mkdtempSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fontDataUrl from '@sealpixel/plugin-annotate/assets/Roboto-Regular.ttf?inline';
import { DEFAULT_FONT, defaultPlugins } from '@sealpixel/plugins';
import { createRenderer } from '@sealpixel/render';
import { testCertificateChain } from '@sealpixel/testing/node';
import type { APIRoute } from 'astro';
import { createDemoApp } from '../infra/src/app.ts';
import { DEMO_LIMITS } from '../infra/src/limits.ts';
import { createDemoSigning, type DemoSigning } from '../infra/src/signing.ts';

// The renderer loads no asset. The host reads the font and passes the bytes.
const font = new Uint8Array(Buffer.from(fontDataUrl.slice(fontDataUrl.indexOf(',') + 1), 'base64'));

// A test chain made with openssl when the route starts, in place of the
// Lambda's secrets, so a local render is signed like a deployed one. One per
// process: Vite evaluates this module again on each change under `pnpm dev`,
// and the chain is kept on globalThis across those, with its directory
// removed when the process ends. Without openssl the route renders unsigned
// and says why once.
const CHAIN = Symbol.for('sealpixel.demo.c2pa-chain');
type Chain = ReturnType<typeof testCertificateChain>;
const held = globalThis as { [CHAIN]?: Chain };
let signing: DemoSigning | undefined;
try {
  if (!held[CHAIN]) {
    const dir = mkdtempSync(join(tmpdir(), 'sealpixel-demo-c2pa-'));
    process.once('exit', () => rmSync(dir, { recursive: true, force: true }));
    held[CHAIN] = testCertificateChain(dir);
  }
  const chain = held[CHAIN];
  signing = await createDemoSigning({
    privateKey: chain.privateKey,
    certificates: chain.certificates,
    plugins: defaultPlugins,
  });
} catch (error) {
  console.error('c2pa signing is off for the local route:', (error as Error).message);
}

const app = createDemoApp({
  renderer: createRenderer({
    plugins: defaultPlugins,
    assets: [{ id: DEFAULT_FONT.id, bytes: font }],
    // The limits of the demo stack, so a local run refuses what the Lambda refuses.
    limits: DEMO_LIMITS,
  }),
  // The files that scripts/fetch-sample-images.mjs put into public/samples.
  // astro.config.mjs sets the absolute path: this build runs only locally.
  readSample: async (file) => new Uint8Array(await readFile(join(__DEMO_SAMPLES_DIR__, file))),
  ...(signing ? { signing } : {}),
});

export const prerender = false;
export const POST: APIRoute = ({ request }) => app(request);
