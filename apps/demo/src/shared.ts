import sampleManifest from '../sample-images.json';

/** One edit log every framework page starts from, so the pages are comparable. */
export const SHARED_LOG = {
  version: 1,
  source: { id: 'landscape', width: 120, height: 80 },
  plugins: {
    annotate: 1,
    crop: 1,
    fill: 1,
    filter: 1,
    finetune: 1,
    frame: 1,
    redact: 1,
    resize: 1,
    sticker: 1,
    watermark: 1,
  },
  ops: [
    { type: 'finetune.set', id: 'shared-1', params: { contrast: 0.2, saturation: 0.3 } },
    { type: 'filter.set', id: 'shared-2', preset: 'warm', strength: 0.6 },
  ],
};

export const FIXTURE_URL = '/fixtures/landscape-120x80.png';

export async function fixtureFile(): Promise<File> {
  const res = await fetch(FIXTURE_URL);
  return new File([await res.blob()], 'landscape.png', { type: 'image/png' });
}

/**
 * Where the parity and server-render pages send a render: the demo's own
 * endpoint (`apps/demo/infra`). `PUBLIC_SEALPIXEL_ENDPOINT` is the Function URL
 * of the deployed stack. Without it, the Node build's local route answers.
 */
export const RENDER_URL = `${(
  (import.meta.env['PUBLIC_SEALPIXEL_ENDPOINT'] as string | undefined) ?? '/api'
).replace(/\/+$/, '')}/render`;

/** A sample original of `sample-images.json`: the endpoint renders it, the page loads the same file. */
export interface SampleImage {
  id: string;
  title: string;
  /** Where the page loads it from. */
  url: string;
  bytes: number;
  width: number;
  height: number;
  author: string;
  license: string;
  licenseUrl: string;
  source: string;
}

/** The original /server loads and the endpoint renders: the first image of the manifest. */
const [first] = sampleManifest.images;
if (!first) throw new Error('sample-images.json names no image');
export const SERVER_SAMPLE: SampleImage = {
  id: first.id,
  title: first.title,
  url: `/samples/${first.file}`,
  bytes: first.bytes,
  width: first.width,
  height: first.height,
  author: first.author,
  license: first.license,
  licenseUrl: first.licenseUrl,
  source: first.source,
};

/** The small image /parity renders, in the browser and on the endpoint. */
export const PARITY_FIXTURE = {
  id: 'fixture',
  url: `/samples/${sampleManifest.fixtures[0]?.file ?? 'fixture.png'}`,
} as const;

export interface EndpointRender {
  blob: Blob;
  hash: string;
  width: number;
  height: number;
  /** The file carries a signed C2PA manifest (`x-sealpixel-c2pa: signed`). */
  signed: boolean;
  /** The endpoint holds a key and its signing failed (`x-sealpixel-c2pa: failed`). */
  signingFailed: boolean;
  /** The endpoint's `server-timing`, in ms, plus `roundTrip` as the page measured it. */
  timings: Record<string, number>;
}

/**
 * Sends the edit log to the demo endpoint and returns the rendered file. The
 * request is `{ image, editLog, upTo, output, c2pa }`; with `c2pa: true` an
 * endpoint that holds a key signs the file. `image` names a sample, which
 * the endpoint reads itself, so the request carries no image bytes. `editLog`
 * and `upTo` are the `log` and the `index` from the editor's `getEditLog()`.
 */
export async function renderOnEndpoint(input: {
  image: string;
  editLog: unknown;
  upTo: number;
  output: { format: 'image/png' | 'image/jpeg' | 'image/webp'; quality?: number };
  c2pa?: boolean;
}): Promise<EndpointRender> {
  const started = performance.now();
  const res = await fetch(RENDER_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const detail = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
    throw new Error(
      `${detail.error ?? 'HTTP'} ${res.status}: ${detail.message ?? res.statusText}`.trim(),
    );
  }
  const blob = await res.blob();
  const timings: Record<string, number> = {};
  for (const part of (res.headers.get('server-timing') ?? '').split(',')) {
    const match = /^\s*([\w-]+);dur=([\d.]+)/.exec(part);
    if (match) timings[match[1] as string] = Number(match[2]);
  }
  timings['roundTrip'] = performance.now() - started;
  return {
    blob,
    hash: res.headers.get('x-sealpixel-hash') ?? '',
    signed: res.headers.get('x-sealpixel-c2pa') === 'signed',
    signingFailed: res.headers.get('x-sealpixel-c2pa') === 'failed',
    width: Number(res.headers.get('x-sealpixel-width')),
    height: Number(res.headers.get('x-sealpixel-height')),
    timings,
  };
}
