/**
 * RGBA8 pixel buffer, straight alpha, row-major, no padding.
 * `data.length === width * height * 4`.
 */
export interface RgbaBuffer {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

/** Result of decoding a container into pixels. */
export interface DecodedImage extends RgbaBuffer {
  /** Container the bytes came from, e.g. `image/png`. */
  readonly mimeType: string;
  /**
   * The ICC profile the container carried, as stored. Pass it to `encode` so
   * the output keeps it; the pixels are not colour managed and mean the same
   * only with their profile. Absent when the source declared none.
   */
  readonly icc?: Uint8Array;
}

/** Which build of the core produced a render, as a render manifest records it. */
export interface RendererIdentity {
  readonly kind: 'wasm';
  /** The npm version of `@sealpixel/wasm`, which the core crate shares. */
  readonly version: string;
  /**
   * sha256 of the WebAssembly binary. The shipped binary's hash when the
   * default loader ran, the hash of the bytes when `module` gave bytes or a
   * path, `null` when `module` was a URL, a `Response` or a compiled module.
   */
  readonly binarySha256: string | null;
}

/**
 * Typed surface over the WASM exports. Every call copies its input into WASM
 * memory and copies the result out, so callers never hold views into the
 * WASM heap.
 */
export interface SealpixelWasm {
  /** Version of the Rust core compiled into this binary. */
  version(): string;
  /** SHA-256 of `bytes`, lowercase hex. */
  sha256Hex(bytes: Uint8Array): string;
  /**
   * The pixel hash of a buffer: sha256 over its width and height as
   * big-endian u32 and its pixels. A render manifest records it.
   */
  pixelHash(image: RgbaBuffer): string;
  /** This build, as a render manifest names it. */
  identity(): RendererIdentity;
  /** Decodes PNG (and, in later milestones, JPEG and WebP). */
  decode(bytes: Uint8Array): DecodedImage;
  /**
   * Encodes pixels using `OutputOptions` JSON, e.g. `{"format":"png"}`. `icc`
   * is written into the output unchanged, whatever the format.
   */
  encode(image: RgbaBuffer, optionsJson: string, icc?: Uint8Array): Uint8Array<ArrayBuffer>;
  /**
   * Executes a `RenderPlan` JSON on the pixels. With `pixelHash`, the result
   * carries the pixel hash, computed while the pixels were still in wasm
   * memory, so no buffer travels back for it.
   */
  renderRgba(
    image: RgbaBuffer,
    planJson: string,
    options?: { pixelHash?: boolean },
  ): RgbaBuffer & { pixelHash?: string };
  /** Stage geometry (JSON) for a plan executed on a buffer of the given size. */
  resolveGeometry(planJson: string, width: number, height: number): string;
  /**
   * The C2PA manifest definition of a plan, as JSON: its actions in the C2PA
   * vocabulary, for the host's signer. `inputJson` is the core's
   * `DefinitionInput`.
   */
  manifestDefinition(planJson: string, inputJson: string): string;
  /** Deterministic downscale so the longer side is at most `maxSide`. Never upscales. */
  resizeWorkingCopy(image: RgbaBuffer, maxSide: number): RgbaBuffer;
  /** Stores a font or image for kernels that reference it by id. Verify the hash first. */
  assetPut(id: string, bytes: Uint8Array): void;
  assetHas(id: string): boolean;
  assetClear(): void;
}

/**
 * Error thrown by every `SealpixelWasm` method. `name` is the stable code from
 * the Rust core (`INVALID_PLAN`, `DECODE_FAILED`, ...), `message` the detail.
 */
export interface SealpixelWasmError extends Error {
  readonly name: SealpixelErrorCode | string;
}

export type SealpixelErrorCode =
  | 'DECODE_FAILED'
  | 'ENCODE_FAILED'
  | 'UNSUPPORTED_FORMAT'
  | 'INVALID_PLAN'
  | 'TOO_LARGE'
  | 'BUFFER_MISMATCH'
  | 'SOURCE_MISMATCH'
  | 'MISSING_ASSET'
  | 'ALREADY_TAKEN';

/** Input accepted by the loaders when the caller supplies the binary itself. */
export type WasmSource = WebAssembly.Module | BufferSource | URL | Response | string;

export interface LoadOptions {
  /**
   * Pre-fetched binary, compiled module, URL or path. When omitted, the
   * runtime-specific loader locates `sealpixel_core_bg.wasm` next to the glue.
   * A process runs the binary of its first load. A later load that passes
   * bytes with a different sha256 fails with `SOURCE_MISMATCH`.
   */
  module?: WasmSource;
}
