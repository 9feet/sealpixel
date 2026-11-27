/**
 * The demo render endpoint as a fetch handler: `(Request) => Response`.
 *
 * This is demo code. The routing, the request shape, the status codes and the
 * body limit belong to this demo, not to Sealpixel. `@sealpixel/render` takes
 * the original bytes and the edit log and returns the rendered file. Everything
 * around that call is here.
 *
 * Two thin adapters use it: the Lambda entry in `handler.ts` and the local
 * Astro route of the demo (`apps/demo/src/render-route.ts`).
 *
 * Request: `POST /render` with JSON `{ image, editLog, upTo?, output?, c2pa? }`.
 * `image` is the id of a sample in `apps/demo/sample-images.json`. The endpoint
 * reads that original itself, so the request carries no image bytes. `editLog`
 * and `upTo` are the `log` and the `index` from the editor's `getEditLog()`.
 * The renderer checks `log.source.hash`, when the log has one, against the
 * file.
 *
 * Response 200: the rendered file as the body. The headers carry the sha256
 * (`x-sealpixel-hash`), the size (`x-sealpixel-width`, `x-sealpixel-height`)
 * and the timings (`server-timing`). With `c2pa: true` on an endpoint that
 * holds a signing key, the body is the file with a signed C2PA manifest in
 * it and `x-sealpixel-c2pa: signed` says so; `x-sealpixel-hash` stays the
 * hash of the render, which the manifest's pixels still match. A signing
 * that fails or outruns its budget is logged, and the render goes out
 * unsigned with `x-sealpixel-c2pa: failed`: the render is the answer, the
 * manifest is the extra. An endpoint that holds no key sends no such header.
 * Any other status has a JSON body `{ error, message }`, where
 * `error` is the `SealpixelError` code.
 */
import { type OutputOptions, SealpixelError, type SealpixelErrorCode } from '@sealpixel/core';
import type { Renderer } from '@sealpixel/render';
import { MAX_BODY_BYTES, RENDER_TIMEOUT_MS, SIGN_TIMEOUT_MS } from './limits.js';
import { SAMPLES } from './samples.js';
import type { DemoSigning } from './signing.js';

export interface DemoAppOptions {
  renderer: Renderer;
  /** Reads a sample by its file name, for example `street.jpg`. */
  readSample: (file: string) => Promise<Uint8Array>;
  /** Largest request body in bytes. Default 1 MB. */
  maxBodyBytes?: number;
  /** A render that runs longer is aborted with 504. Default 45 s. */
  timeoutMs?: number;
  /** Signs the render when the request asks for it. Without it, `c2pa: true` renders unsigned. */
  signing?: DemoSigning;
  /** A signing that runs longer leaves the render unsigned. Default 10 s. */
  signTimeoutMs?: number;
}

/** The headers a browser on another origin must be allowed to read. */
export const EXPOSED_HEADERS = [
  'x-sealpixel-hash',
  'x-sealpixel-width',
  'x-sealpixel-height',
  'x-sealpixel-c2pa',
  'server-timing',
] as const;

const STATUS: Partial<Record<SealpixelErrorCode, number>> = {
  INVALID_REQUEST: 400,
  INVALID_EDIT_LOG: 400,
  UNKNOWN_PLUGIN: 400,
  OPTION_VIOLATION: 400,
  TOO_LARGE: 413,
  UNSUPPORTED_FORMAT: 415,
  DECODE_FAILED: 415,
  SOURCE_MISMATCH: 422,
  MISSING_ASSET: 422,
  TIMEOUT: 504,
  ABORTED: 504,
  BUSY: 503,
};

/** Seconds a client waits after `BUSY` before it sends the request again. */
const BUSY_RETRY_AFTER_SECONDS = 2;

export function createDemoApp(options: DemoAppOptions): (req: Request) => Promise<Response> {
  const maxBodyBytes = options.maxBodyBytes ?? MAX_BODY_BYTES;
  const timeoutMs = options.timeoutMs ?? RENDER_TIMEOUT_MS;
  const signTimeoutMs = options.signTimeoutMs ?? SIGN_TIMEOUT_MS;

  return async (req) => {
    const { pathname } = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204 });
    if (!pathname.endsWith('/render')) {
      return fail(new SealpixelError('INVALID_REQUEST', 'use POST /render'), 404);
    }
    if (req.method !== 'POST') {
      return fail(new SealpixelError('INVALID_REQUEST', 'use POST /render'), 405);
    }
    try {
      const body = await readBody(req, maxBodyBytes);
      const output = parseOutput(body['output']);
      const wantsC2pa = parseC2pa(body['c2pa']);
      const sample = typeof body['image'] === 'string' ? SAMPLES.get(body['image']) : undefined;
      if (!sample) {
        throw new SealpixelError(
          'INVALID_REQUEST',
          `image must be one of ${[...SAMPLES.keys()].join(', ')}`,
        );
      }
      const original = await options.readSample(sample.file).catch((error: unknown) => {
        // The log keeps the cause. The answer names no path of the endpoint.
        console.error(`reading sample ${sample.file} failed`, error);
        throw new SealpixelError(
          'SOURCE_UNAVAILABLE',
          `sample "${sample.id}" is not available on this endpoint`,
        );
      });
      const result = await options.renderer.render({
        original,
        editLog: body['editLog'],
        ...(body['upTo'] === undefined ? {} : { upTo: body['upTo'] as number }),
        ...(output ? { output } : {}),
        signal: AbortSignal.timeout(timeoutMs),
      });
      let bytes: Uint8Array = result.bytes;
      let c2pa: 'signed' | 'failed' | undefined;
      if (wantsC2pa && options.signing) {
        const started = performance.now();
        try {
          bytes = await within(
            options.signing.sign({
              image: result.bytes,
              format: result.mimeType,
              log: body['editLog'],
              ...(body['upTo'] === undefined ? {} : { upTo: body['upTo'] as number }),
              // The package reads the parent's format from its bytes.
              parent: { bytes: original, title: sample.file },
              title: `render-${result.hash.slice(0, 8)}.${extensionOf(result.mimeType)}`,
            }),
            signTimeoutMs,
          );
          c2pa = 'signed';
        } catch (error) {
          // The render stands; the log keeps the cause, and the header says
          // that a key is here and the signing failed.
          c2pa = 'failed';
          console.error('c2pa signing failed, the render goes out unsigned', error);
        }
        result.timings['sign'] = performance.now() - started;
      }
      return new Response(bytes as Uint8Array<ArrayBuffer>, {
        status: 200,
        headers: {
          'content-type': result.mimeType,
          'cache-control': 'no-store',
          'x-sealpixel-hash': result.hash,
          ...(c2pa ? { 'x-sealpixel-c2pa': c2pa } : {}),
          'x-sealpixel-width': String(result.width),
          'x-sealpixel-height': String(result.height),
          'server-timing': Object.entries(result.timings)
            .map(([name, ms]) => `${name};dur=${ms.toFixed(1)}`)
            .join(', '),
        },
      });
    } catch (error) {
      // A plain Error carries no code. It is this endpoint's fault, not the caller's.
      if (!(error instanceof Error && /^[A-Z_]+$/.test(error.name))) {
        console.error('render request failed', error);
        return fail({ name: 'INTERNAL', message: 'the endpoint failed to render' }, 500);
      }
      const e = SealpixelError.from(error);
      return fail(
        e,
        STATUS[e.name] ?? 500,
        e.name === 'BUSY' ? { 'retry-after': String(BUSY_RETRY_AFTER_SECONDS) } : {},
      );
    }
  };
}

async function readBody(req: Request, maxBytes: number): Promise<Record<string, unknown>> {
  const declared = Number(req.headers.get('content-length') ?? Number.NaN);
  if (declared > maxBytes) {
    throw new SealpixelError('TOO_LARGE', `request body of ${declared} bytes exceeds ${maxBytes}`);
  }
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.byteLength > maxBytes) {
    throw new SealpixelError(
      'TOO_LARGE',
      `request body of ${bytes.byteLength} bytes exceeds ${maxBytes}`,
    );
  }
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new SealpixelError('INVALID_REQUEST', 'the request body is not JSON');
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new SealpixelError('INVALID_REQUEST', 'the request body must be a JSON object');
  }
  return value as Record<string, unknown>;
}

function parseOutput(value: unknown): OutputOptions | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'object' || value === null) {
    throw new SealpixelError('INVALID_REQUEST', 'output must be an object');
  }
  const { format, quality } = value as { format?: unknown; quality?: unknown };
  if (quality !== undefined && (typeof quality !== 'number' || !(quality >= 0 && quality <= 1))) {
    throw new SealpixelError('INVALID_REQUEST', 'output.quality must be a number from 0 to 1');
  }
  // The renderer checks the format.
  return {
    format: format as OutputOptions['format'],
    ...(quality === undefined ? {} : { quality }),
  };
}

function parseC2pa(value: unknown): boolean {
  if (value === undefined) return false;
  if (typeof value !== 'boolean') {
    throw new SealpixelError('INVALID_REQUEST', 'c2pa must be true or false');
  }
  return value;
}

/** Rejects after `ms`; the work itself is not stopped, only no longer waited for. */
function within<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new SealpixelError('TIMEOUT', `signing exceeded ${ms} ms`)),
      ms,
    );
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

function extensionOf(mimeType: string): string {
  return mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
}

// `name` is a SealpixelError code, or INTERNAL for this endpoint's own failures.
function fail(
  error: { name: string; message: string },
  status: number,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify({ error: error.name, message: error.message }), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  });
}
