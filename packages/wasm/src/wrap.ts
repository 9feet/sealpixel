import { PACKAGE_VERSION } from './generated/package-info.js';
import type * as Glue from './generated/sealpixel_core.js';
import type { DecodedImage, RendererIdentity, RgbaBuffer, SealpixelWasm } from './types.js';

/**
 * Wraps the raw wasm-bindgen exports into the typed `SealpixelWasm` surface.
 * The glue module must already be initialised. `binarySha256` is the hash of
 * the binary it was initialised with, or `null` when the loader never saw
 * its bytes.
 */
export function wrap(
  glue: typeof Glue,
  binarySha256: string | null | (() => string | null),
): SealpixelWasm {
  // Hashed on the first `identity()` call, not on load: a render that asks
  // for no manifest never pays for it.
  let identity: RendererIdentity | undefined;
  return {
    version: () => glue.version(),
    sha256Hex: (bytes) => glue.sha256_hex(bytes),
    pixelHash: (image) => glue.pixelHashHex(image.width, image.height, image.data),
    identity: () => {
      identity ??= {
        kind: 'wasm',
        version: PACKAGE_VERSION,
        binarySha256: typeof binarySha256 === 'function' ? binarySha256() : binarySha256,
      };
      return identity;
    },
    decode: (bytes): DecodedImage => {
      const decoded = glue.decode(bytes);
      try {
        const icc = decoded.icc;
        return {
          width: decoded.width,
          height: decoded.height,
          mimeType: decoded.mimeType,
          data: decoded.takeData(),
          ...(icc === undefined ? {} : { icc }),
        };
      } finally {
        decoded.free();
      }
    },
    // The glue returns `subarray(...).slice()`: a copy with its own ArrayBuffer,
    // outside the wasm memory. Its declared type is only wider.
    encode: (image, optionsJson, icc) =>
      glue.encode(
        image.width,
        image.height,
        image.data,
        optionsJson,
        icc,
      ) as Uint8Array<ArrayBuffer>,
    renderRgba: (image, planJson, options) => {
      const rendered = glue.renderRgba(
        image.width,
        image.height,
        image.data,
        planJson,
        options?.pixelHash ?? false,
      );
      try {
        const pixelHash = rendered.pixelHash;
        return {
          width: rendered.width,
          height: rendered.height,
          data: rendered.takeData(),
          ...(pixelHash === undefined ? {} : { pixelHash }),
        };
      } finally {
        rendered.free();
      }
    },
    resolveGeometry: (planJson, width, height) => glue.resolveGeometry(planJson, width, height),
    manifestDefinition: (planJson, inputJson) => glue.manifestDefinition(planJson, inputJson),
    resizeWorkingCopy: (image, maxSide): RgbaBuffer =>
      takeRendered(glue.resizeWorkingCopy(image.width, image.height, image.data, maxSide)),
    assetPut: (id, bytes) => glue.assetPut(id, bytes),
    assetHas: (id) => glue.assetHas(id),
    assetClear: () => glue.assetClear(),
  };
}

function takeRendered(rendered: Glue.RenderedImage): RgbaBuffer {
  try {
    return { width: rendered.width, height: rendered.height, data: rendered.takeData() };
  } finally {
    rendered.free();
  }
}

/** The sha256 of a `module` the loader holds as bytes, or `null` for a URL, a `Response` or a compiled module. */
export function sourceSha256(glue: typeof Glue, source: unknown): string | null {
  if (source instanceof Uint8Array) return glue.sha256_hex(source);
  if (source instanceof ArrayBuffer) return glue.sha256_hex(new Uint8Array(source));
  if (ArrayBuffer.isView(source))
    return glue.sha256_hex(new Uint8Array(source.buffer, source.byteOffset, source.byteLength));
  return null;
}

/**
 * Initialises the glue once and gives every load the identity of the binary
 * that runs. wasm-bindgen's init returns early once an instance exists, so a
 * later load runs the first binary, whatever `source` it passes. A later load
 * whose bytes have another sha256 fails with `SOURCE_MISMATCH`. When either
 * hash is unknown (a URL, a `Response`, a compiled module), the load gets the
 * identity of the binary that runs.
 */
export function initialiser(
  glue: typeof Glue,
): (source: Glue.InitInput, sha256: () => string | null) => Promise<SealpixelWasm> {
  let running: Promise<() => string | null> | undefined;
  return async (source, sha256) => {
    if (running === undefined) {
      const runningSha256 = memo(sha256);
      running = glue.default({ module_or_path: source }).then(
        () => runningSha256,
        (error: unknown) => {
          running = undefined;
          throw error;
        },
      );
      return wrap(glue, await running);
    }
    const runningSha256 = await running;
    const requested = sha256();
    const actual = runningSha256();
    if (requested !== null && actual !== null && requested !== actual) {
      const error = new Error(
        `The core runs the binary with sha256 ${actual}. This load gives a binary with sha256 ${requested}. ` +
          'A process runs one core binary. Load the same binary in each call, or load the other binary in a different worker or process.',
      );
      error.name = 'SOURCE_MISMATCH';
      throw error;
    }
    return wrap(glue, runningSha256);
  };
}

function memo<T>(compute: () => T): () => T {
  let done = false;
  let value: T;
  return () => {
    if (!done) {
      value = compute();
      done = true;
    }
    return value;
  };
}

/** Memoises one initialisation per process so repeated loads are free. */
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
