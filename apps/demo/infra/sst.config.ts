/// <reference path="./.sst/platform/config.d.ts" />
/**
 * Demo render endpoint. Declarative: `sst deploy` twice yields no diff.
 *
 * One `Function`: Node 24, 3008 MB, 60 s, arm64 by default, Function URL with
 * CORS for the demo
 * origin. Reserved concurrency and the token bucket in `src/rate-limit.ts` cap
 * the spend together. The wasm binary, the font and the sample originals are
 * copied in beside the bundle. A request names a sample by its id, so the
 * request is small and the endpoint renders only these images.
 *
 * Two secrets hold the test certificate the endpoint signs with: the key and
 * the chain as PEM, set with `sst secret set` (README, "Signing"). They reach
 * the function as environment variables. Their placeholder is empty, so a
 * stage without them deploys and renders unsigned.
 *
 * Run `node ../scripts/fetch-sample-images.mjs` before a deploy (the `deploy`
 * script does). It puts the samples into `../public/samples`, where
 * `copyFiles` takes them from.
 *
 * No bucket: the response carries the rendered file. It is streamed, because a
 * buffered Function URL response is capped at 6 MB and a streamed one at
 * 200 MB.
 *
 * The local origin is 4180, which is the demo's own port (`apps/demo`).
 */
export default $config({
  app(input) {
    return {
      name: 'sealpixel-demo-render',
      removal: input?.stage === 'production' ? 'retain' : 'remove',
      home: 'aws',
    };
  },
  async run() {
    // esbuild bundles the config, so this JSON is read at build time, relative
    // to this file. A missing sample fails the copy, so run the fetch first.
    const { default: manifest } = await import('../sample-images.json', {
      with: { type: 'json' },
    });
    const samples = [...manifest.images, ...manifest.fixtures].map((s) => s.file);

    const signingKey = new sst.Secret('C2paSigningKey', '');
    const certificates = new sst.Secret('C2paCertificates', '');

    const fn = new sst.aws.Function('Render', {
      handler: 'src/handler.handler',
      runtime: 'nodejs24.x',
      // 3008 MB for 48 MP: estimateMemoryMB gives about 1390 MB, a local
      // process peaked at 1.3 GB for one 47 MP sample (measured before the
      // manifest shrank to one 25 MP photo) and at 2.0 GB when 45 MP and
      // 47 MP renders alternate. See src/limits.ts.
      memory: '3008 MB',
      // The render aborts at 45 s (src/limits.ts). A 47 MP render took about
      // 2.3 s on a laptop core (decode, render and encode). The warm-up in
      // src/handler.ts runs in the init phase, which has its own 10 s limit.
      timeout: '60 seconds',
      // arm64 unless SEALPIXEL_RENDER_ARCH=x86_64 is set for the deploy. The
      // rendered bytes are the same on both, because the bundle holds no
      // native code: the core is WebAssembly, the font and the samples are
      // data. Only the time and the price per GB-second differ, and arm64
      // costs less per GB-second. See "Architecture" in the README.
      architecture: process.env.SEALPIXEL_RENDER_ARCH === 'x86_64' ? 'x86_64' : 'arm64',
      // Invoke mode RESPONSE_STREAM on the Function URL. The handler wraps
      // itself in awslambda.streamifyResponse to match.
      streaming: true,
      environment: {
        SEALPIXEL_RENDERS_PER_MINUTE: '10',
        // The test certificate the endpoint signs with, from the two secrets.
        // Lambda caps the environment at 4 KB in all: an ES256 key with a
        // two-certificate chain is about 2 KB; an RSA chain would not fit,
        // and would need `link` and `Resource` instead. Empty: the endpoint
        // renders unsigned.
        SEALPIXEL_C2PA_KEY: signingKey.value,
        SEALPIXEL_C2PA_CERTIFICATES: certificates.value,
        // An RFC 3161 timestamp authority for the signature's time, such as
        // http://timestamp.digicert.com. Empty: the signature carries no
        // trusted time, and no render depends on a third party.
        SEALPIXEL_C2PA_TSA: process.env.SEALPIXEL_C2PA_TSA ?? '',
      },
      url: {
        cors: {
          allowOrigins: ['https://demo.sealpixel.dev', 'http://localhost:4180'],
          // No OPTIONS: a Function URL caps each allowMethods member at six
          // characters, and Lambda answers the preflight itself. Listing it
          // fails CreateFunctionUrlConfig with a ValidationException.
          allowMethods: ['POST'],
          allowHeaders: ['content-type'],
          // EXPOSED_HEADERS in src/app.ts. Without them the page cannot read
          // the hash, the size or the timings of a cross-origin response.
          exposeHeaders: [
            'x-sealpixel-hash',
            'x-sealpixel-width',
            'x-sealpixel-height',
            'x-sealpixel-c2pa',
            'server-timing',
          ],
        },
      },
      // The handler reads every file relative to import.meta.url, which in the
      // bundle is /var/task/bundle.mjs. A Lambda has no node_modules to fall
      // back on. The code package goes through S3, so its limit is 250 MB
      // unzipped: the sample adds about 13 MB.
      copyFiles: [
        ...samples.map((file) => ({
          from: `../${manifest.dir}/${file}`,
          to: `samples/${file}`,
        })),
        {
          from: '../../../packages/wasm/dist/generated/sealpixel_core_bg.wasm',
          to: 'sealpixel_core_bg.wasm',
        },
        {
          from: '../../../packages/c2pa-sign/dist/generated/sealpixel_c2pa_sign_bg.wasm',
          to: 'sealpixel_c2pa_sign_bg.wasm',
        },
        {
          from: '../../../packages/plugins/annotate/assets/Roboto-Regular.ttf',
          to: 'Roboto-Regular.ttf',
        },
      ],
      nodejs: {
        // Only `target` reaches esbuild: SST's EsbuildOptions is a Pick of ten
        // keys and `platform` and `format` are not among them. SST decides both
        // for a Lambda itself.
        esbuild: { target: 'node24' },
      },
      transform: {
        // 2, not 5: the endpoint is unauthenticated, so concurrency is the
        // only cap on what an unattended caller can spend. A demo does not
        // need five renders at once.
        function: { reservedConcurrentExecutions: 2 },
      },
    });

    return { url: fn.url };
  },
});
