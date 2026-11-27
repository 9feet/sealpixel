import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type OutputOptions, SealpixelError } from '@sealpixel/core';
import { DEFAULT_FONT, defaultPlugins } from '@sealpixel/plugins';
import { createRenderer } from '@sealpixel/render';
import { testCertificateChain } from '@sealpixel/testing/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDemoApp } from '../src/app.js';
import { toRequest } from '../src/event.js';
import { DEMO_LIMITS } from '../src/limits.js';
import { SAMPLES } from '../src/samples.js';
import {
  CLAIM_GENERATOR,
  createDemoSigning,
  type DemoSigning,
  signingCertificateValidTo,
} from '../src/signing.js';

const fixtures = join(import.meta.dirname, '..', '..', '..', '..', 'fixtures');
const goldens = JSON.parse(readFileSync(join(fixtures, 'goldens.json'), 'utf8')) as {
  cases: { id: string; image: string; log: unknown; output: OutputOptions; hash: string }[];
};
const golden = (id: string) => {
  const c = goldens.cases.find((x) => x.id === id);
  if (c?.image !== 'landscape-120x80.png') throw new Error(`no golden ${id} on the fixture`);
  return c;
};
const font = new Uint8Array(readFileSync(join(fixtures, 'assets', 'Roboto-Regular.ttf')));
const fixture = new Uint8Array(readFileSync(join(fixtures, 'images', 'landscape-120x80.png')));
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

const renderer = createRenderer({
  plugins: defaultPlugins,
  assets: [{ id: DEFAULT_FONT.id, bytes: font }],
  limits: DEMO_LIMITS,
});
/** Only the fixture is on disk in a unit test. The samples are downloads. */
const reads: string[] = [];
const readSample = async (file: string) => {
  reads.push(file);
  if (file === 'fixture.png') return fixture;
  throw new Error(`ENOENT: /var/task/samples/${file}`);
};
const app = createDemoApp({ renderer, readSample });

const post = (body: unknown, path = '/render') =>
  new Request(`https://demo.invalid${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('the samples', () => {
  it('are the original of /server and the fixture of /parity', () => {
    expect([...SAMPLES.keys()]).toEqual(['street', 'fixture']);
    for (const s of SAMPLES.values()) {
      if (s.id === 'fixture') continue;
      const mp = (s.width * s.height) / 1e6;
      expect(mp, s.id).toBeGreaterThanOrEqual(24);
      expect(mp, s.id).toBeLessThanOrEqual(DEMO_LIMITS.maxMegapixels);
    }
  });

  it('match the repository fixture byte for byte', () => {
    const manifest = JSON.parse(
      readFileSync(join(import.meta.dirname, '..', '..', 'sample-images.json'), 'utf8'),
    ) as { fixtures: { sha256: string }[]; images: { bytes: number }[] };
    expect(manifest.fixtures[0]?.sha256).toBe(sha256(fixture));
    // The file stays within the 25 MiB a static host serves per file.
    for (const i of manifest.images) expect(i.bytes).toBeLessThanOrEqual(25 * 1024 * 1024);
  });
});

describe('POST /render', () => {
  it('returns the rendered file with the hash, the size and the timings in headers', async () => {
    const c = golden('ops/annotate-text-roboto');
    const res = await app(post({ image: 'fixture', editLog: c.log, output: c.output }));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe(c.output.format);
    // The font reached the core: the text golden renders to its recorded hash.
    expect(sha256(new Uint8Array(await res.arrayBuffer()))).toBe(c.hash);
    expect(res.headers.get('x-sealpixel-hash')).toBe(c.hash);
    expect(res.headers.get('x-sealpixel-width')).toBe('120');
    expect(res.headers.get('x-sealpixel-height')).toBe('80');
    expect(res.headers.get('server-timing')).toMatch(/^check;dur=[\d.]+, .*total;dur=[\d.]+$/);
  });

  it('renders ops[0..upTo) only', async () => {
    const c = golden('ops/full-pipeline');
    const direct = await renderer.render({
      original: fixture,
      editLog: c.log,
      upTo: 1,
      output: c.output,
    });
    const res = await app(post({ image: 'fixture', editLog: c.log, upTo: 1, output: c.output }));
    expect(res.status).toBe(200);
    expect(res.headers.get('x-sealpixel-hash')).toBe(direct.hash);
    expect(direct.hash).not.toBe(c.hash);
  });

  it('checks log.source.hash against the file it reads', async () => {
    const c = golden('ops/full-pipeline');
    const log = structuredClone(c.log) as { source: { hash?: string } };
    log.source.hash = sha256(fixture);
    expect((await app(post({ image: 'fixture', editLog: log }))).status).toBe(200);
    log.source.hash = '0'.repeat(64);
    const res = await app(post({ image: 'fixture', editLog: log }));
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: 'SOURCE_MISMATCH' });
  });

  it('answers a renderer error with its code and a matching status', async () => {
    const c = golden('ops/full-pipeline');
    const log = structuredClone(c.log) as { source: { width: number } };
    log.source.width += 1;
    const res = await app(post({ image: 'fixture', editLog: log }));
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: 'SOURCE_MISMATCH' });
  });

  it('refuses an image that is not a sample, and reads nothing for it', async () => {
    reads.length = 0;
    for (const image of ['nope', '../../etc/passwd', 'fixture.png', 42, undefined]) {
      const res = await app(post({ image, editLog: {} }));
      expect(res.status, String(image)).toBe(400);
      expect(await res.json()).toMatchObject({
        error: 'INVALID_REQUEST',
        message: 'image must be one of street, fixture',
      });
    }
    expect(reads).toEqual([]);
  });

  it('takes no image bytes', async () => {
    const res = await app(post({ original: 'iVBORw0KGgo=', editLog: {} }));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'INVALID_REQUEST' });
  });

  it('answers 500 without a path when a sample is missing on the endpoint', async () => {
    const res = await app(post({ image: 'street', editLog: {} }));
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string; message: string };
    expect(body).toEqual({
      error: 'SOURCE_UNAVAILABLE',
      message: 'sample "street" is not available on this endpoint',
    });
  });

  it('refuses a request that is not the documented shape', async () => {
    const cases: [unknown, number, string][] = [
      ['not json', 400, 'INVALID_REQUEST'],
      [[1], 400, 'INVALID_REQUEST'],
      [
        { image: 'fixture', editLog: {}, output: { format: 'image/png', quality: 2 } },
        400,
        'INVALID_REQUEST',
      ],
      [{ image: 'fixture', editLog: { version: 1 } }, 400, 'INVALID_EDIT_LOG'],
    ];
    for (const [body, status, error] of cases) {
      const res = await app(post(body));
      expect(res.status, JSON.stringify(body)).toBe(status);
      expect(await res.json()).toMatchObject({ error });
    }
  });

  it('refuses a body above 1 MB before it parses it', async () => {
    const res = await app(post({ image: 'fixture', editLog: { pad: 'A'.repeat(1024 * 1024) } }));
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ error: 'TOO_LARGE' });
  });
});

describe('POST /render with c2pa: true', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sealpixel-demo-c2pa-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  let signing: DemoSigning;
  beforeAll(async () => {
    const chain = testCertificateChain(dir);
    signing = await createDemoSigning({
      privateKey: chain.privateKey,
      certificates: chain.certificates,
      plugins: defaultPlugins,
    });
  });

  it('signs the render with the definition of the log, the original as the parent', async () => {
    const signed = createDemoApp({ renderer, readSample, signing });
    const c = golden('ops/redact-then-crop-and-filter');
    const output = { format: 'image/jpeg' } as const;
    const plain = await app(post({ image: 'fixture', editLog: c.log, output }));
    const res = await signed(post({ image: 'fixture', editLog: c.log, output, c2pa: true }));
    expect(res.status).toBe(200);
    expect(res.headers.get('x-sealpixel-c2pa')).toBe('signed');
    // The hash names the render; the signed file is the render plus the manifest.
    expect(res.headers.get('x-sealpixel-hash')).toBe(plain.headers.get('x-sealpixel-hash'));
    expect(res.headers.get('server-timing')).toMatch(/sign;dur=[\d.]+$/);
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(bytes.byteLength).toBeGreaterThan((await plain.arrayBuffer()).byteLength);
    const report = signing.c2pa.read(bytes, 'image/jpeg');
    if (!report) throw new Error('no manifest in the signed file');
    expect(report.validation_state).toBe('Valid');
    const active = report.manifests[report.active_manifest ?? ''] as {
      title?: string;
      claim_generator_info?: { name: string; version?: string }[];
      ingredients?: { title?: string; relationship?: string }[];
      assertions: { label: string; data: { actions: { action: string }[] } }[];
    };
    expect(active.title).toMatch(/^render-[0-9a-f]{8}\.jpg$/);
    // The demo is the claim generator, so a viewer names it, not the certificate.
    expect(active.claim_generator_info?.[0]).toMatchObject(CLAIM_GENERATOR);
    expect(active.ingredients?.[0]).toMatchObject({
      title: 'fixture.png',
      relationship: 'parentOf',
    });
    const actions =
      active.assertions
        .find((a) => a.label.startsWith('c2pa.actions'))
        ?.data.actions.map((a) => a.action) ?? [];
    expect(actions[0]).toBe('c2pa.opened');
    expect(actions).toContain('c2pa.edited');
    expect(actions).toContain('c2pa.cropped');
    const failures = (
      (report.validation_results as { activeManifest?: { failure?: { code: string }[] } })
        .activeManifest?.failure ?? []
    ).map((f) => f.code);
    expect(failures).toEqual(['signingCredential.untrusted']);
  });

  it('renders unsigned, without the header, on an endpoint that holds no key', async () => {
    const c = golden('ops/full-pipeline');
    const res = await app(post({ image: 'fixture', editLog: c.log, output: c.output, c2pa: true }));
    expect(res.status).toBe(200);
    expect(res.headers.get('x-sealpixel-c2pa')).toBeNull();
    expect(res.headers.get('x-sealpixel-hash')).toBe(c.hash);
  });

  it('answers BUSY with 503 and Retry-After', async () => {
    const busy = createDemoApp({
      renderer: {
        render: () => Promise.reject(new SealpixelError('BUSY', 'the render queue is full')),
        verify: () => Promise.reject(new Error('unused')),
      },
      readSample,
    });
    const res = await busy(post({ image: 'fixture', editLog: {} }));
    expect(res.status).toBe(503);
    expect(res.headers.get('retry-after')).toBe('2');
    expect(await res.json()).toMatchObject({ error: 'BUSY' });
  });

  it('refuses a c2pa flag that is not a boolean', async () => {
    const res = await app(post({ image: 'fixture', editLog: {}, c2pa: 'yes' }));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'INVALID_REQUEST' });
  });

  it('answers the unsigned render when the signing fails or outruns its budget', async () => {
    const c = golden('ops/full-pipeline');
    const broken = createDemoApp({
      renderer,
      readSample,
      signing: {
        c2pa: signing.c2pa,
        sign: () => Promise.reject(new Error('the authority is down')),
      },
    });
    const res = await broken(
      post({ image: 'fixture', editLog: c.log, output: c.output, c2pa: true }),
    );
    expect(res.status).toBe(200);
    // Not absent: an absent header means the endpoint holds no key.
    expect(res.headers.get('x-sealpixel-c2pa')).toBe('failed');
    expect(res.headers.get('x-sealpixel-hash')).toBe(c.hash);
    expect(sha256(new Uint8Array(await res.arrayBuffer()))).toBe(c.hash);
    expect(res.headers.get('server-timing')).toMatch(/sign;dur=/);

    const slow = createDemoApp({
      renderer,
      readSample,
      signing: { c2pa: signing.c2pa, sign: () => new Promise(() => {}) },
      signTimeoutMs: 50,
    });
    const late = await slow(
      post({ image: 'fixture', editLog: c.log, output: c.output, c2pa: true }),
    );
    expect(late.status).toBe(200);
    expect(late.headers.get('x-sealpixel-c2pa')).toBe('failed');
  });

  it('reads the day the signing certificate expires from the chain', () => {
    const day = 24 * 60 * 60 * 1000;
    const longDir = mkdtempSync(join(dir, 'long-'));
    const short = signingCertificateValidTo(testCertificateChain(dir).certificates);
    const long = signingCertificateValidTo(
      testCertificateChain(longDir, { days: 365 }).certificates,
    );
    // openssl counts from now, so a minute of slack covers the run.
    expect(Math.abs(short.getTime() - Date.now() - day)).toBeLessThan(60_000);
    expect(Math.abs(long.getTime() - Date.now() - 365 * day)).toBeLessThan(60_000);
    expect(() => testCertificateChain(longDir, { days: 0 })).toThrow(RangeError);
  });
});

describe('routing', () => {
  it('answers another path with 404 and another method with 405', async () => {
    expect((await app(post({}, '/elsewhere'))).status).toBe(404);
    expect((await app(new Request('https://demo.invalid/render'))).status).toBe(405);
    expect(
      (await app(new Request('https://demo.invalid/render', { method: 'OPTIONS' }))).status,
    ).toBe(204);
  });
});

describe('Function URL event', () => {
  it('becomes a request with the path, the query and a base64 body decoded', async () => {
    const req = toRequest({
      version: '2.0',
      routeKey: '$default',
      rawPath: '/render',
      rawQueryString: 'a=1',
      headers: { 'content-type': 'application/json' },
      body: Buffer.from('{"x":1}').toString('base64'),
      isBase64Encoded: true,
      requestContext: {
        domainName: 'abc.lambda-url.eu-central-1.on.aws',
        http: { method: 'POST', path: '/render' },
      },
    } as never);
    expect(req.method).toBe('POST');
    expect(req.url).toBe('https://abc.lambda-url.eu-central-1.on.aws/render?a=1');
    expect(await req.json()).toEqual({ x: 1 });
  });
});
