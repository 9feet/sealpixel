import type * as Glue from './generated/sealpixel_c2pa_sign.js';
import type { C2paSign, ManifestReport, Signer, SignInput } from './types.js';

/** Wraps the raw wasm-bindgen exports into the typed surface. The glue must be initialised. */
export function wrap(glue: typeof Glue): C2paSign {
  return {
    async sign(input) {
      const { signer } = input;
      const certs = Array.isArray(signer.certificates)
        ? (signer.certificates as readonly Uint8Array[])
        : pemToDer(signer.certificates as string);
      const definition =
        typeof input.definition === 'string' ? input.definition : JSON.stringify(input.definition);
      const options = {
        alg: signer.alg,
        ...(signer.reserveSize === undefined ? {} : { reserveSize: signer.reserveSize }),
        ...(signer.timestampAuthority === undefined
          ? {}
          : { timestampAuthority: signer.timestampAuthority }),
        verifyAfterSign: input.verifyAfterSign ?? true,
        parentFormat: input.parent.format ?? sniff(input.parent.bytes),
        ...(input.parent.title === undefined ? {} : { parentTitle: input.parent.title }),
      };
      // The signer runs in JavaScript; the module only ever sees its result.
      const sign = async (bytes: Uint8Array): Promise<Uint8Array> => {
        const signature = await signer.sign(bytes);
        return signature instanceof Uint8Array ? signature : new Uint8Array(signature);
      };
      const bytes = await glue.sign(
        input.image,
        input.format,
        definition,
        input.parent.bytes,
        [...certs],
        sign,
        JSON.stringify(options),
      );
      return { bytes: bytes as Uint8Array<ArrayBuffer> };
    },
    read: (image, format) => {
      const json = glue.read(image, format);
      return json === '' ? undefined : (JSON.parse(json) as ManifestReport);
    },
    c2paVersion: () => glue.c2paVersion(),
  };
}

/** What the wrapper refuses before the module sees it, in the module's error shape. */
function invalidRequest(message: string): Error {
  const error = new Error(message);
  error.name = 'INVALID_REQUEST';
  return error;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * The container of `bytes` from its first bytes: PNG, JPEG or WebP. The twin
 * of `readImageSize` in `@sealpixel/core`, kept here so this package depends
 * on no other.
 */
function sniff(bytes: Uint8Array): string {
  if (PNG_SIGNATURE.every((b, i) => bytes[i] === b)) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP'
  )
    return 'image/webp';
  throw invalidRequest('the parent is not a PNG, a JPEG or a WebP; pass parent.format');
}

/** Every certificate of a PEM text as DER, in the order written. */
export function pemToDer(pem: string): Uint8Array[] {
  const blocks = pem.matchAll(
    /-----BEGIN CERTIFICATE-----([A-Za-z0-9+/=\s]+)-----END CERTIFICATE-----/g,
  );
  const out: Uint8Array[] = [];
  for (const block of blocks) {
    const b64 = (block[1] ?? '').replace(/\s+/g, '');
    out.push(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
  }
  if (out.length === 0) throw invalidRequest('no certificate in the PEM text');
  return out;
}

export type { Signer };

/** Memoises one initialisation per process so repeated loads are free. The twin of `once` in `@sealpixel/wasm`. */
export function once<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | undefined;
  return () => {
    pending ??= load().catch((error) => {
      pending = undefined;
      throw error;
    });
    return pending;
  };
}
