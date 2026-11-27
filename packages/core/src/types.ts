import type { RgbaBuffer } from '@sealpixel/wasm';

export type { DecodedImage, RgbaBuffer, SealpixelWasm } from '@sealpixel/wasm';

/** Normalised coordinate in 0..1. */
export type Unit = number;
/** Length in pixels of the logical, full-resolution stage. */
export type SourcePx = number;
export type Radians = number;

export interface Point {
  x: Unit;
  y: Unit;
}
export interface Rect {
  x: Unit;
  y: Unit;
  width: Unit;
  height: Unit;
}
/** sRGB colour with straight alpha, each channel 0..1. */
export type Color = [r: number, g: number, b: number, a: number];

/** Identity and logical dimensions of the original image after EXIF orientation. */
export interface SourceDescriptor {
  id: string;
  width: number;
  height: number;
  /** sha256 of the original bytes. The server verifies it before rendering. */
  hash?: string;
  mimeType?: string;
}

/** Augmented by plugins via `declare module '@sealpixel/core'`. */
// biome-ignore lint/suspicious/noEmptyInterface: augmentation target
export interface OperationRegistry {}
export type OperationType = keyof OperationRegistry & string;
/**
 * Union of every registered operation. Falls back to the bare base shape when
 * no plugin has augmented the registry (for example inside `@sealpixel/core`'s
 * own tests), so generic code can still read `type` and `id`.
 */
export type Operation = [OperationType] extends [never]
  ? OperationBase<string>
  : OperationRegistry[OperationType];

export interface OperationBase<T extends string> {
  type: T;
  /** Unique per log entry. Ignored by the renderer. */
  id: string;
  /** Wall-clock timestamp. Ignored by the renderer. */
  at?: number | undefined;
}

/** The only state of an editing session. Serialisable as JSON. */
export interface EditLog {
  version: 1;
  source: SourceDescriptor;
  /** Plugin id to plugin version, for migrations. */
  plugins: Record<string, number>;
  /**
   * Assets the ops reference that are not declared by a plugin (for example
   * an uploaded sticker). Hosts must make `url` reachable for other devices
   * and the server.
   */
  assets?: import('./plugin.js').AssetDeclaration[];
  ops: Operation[];
}

/** Undo/redo position over an edit log: `ops[0..index)` is the current state. */
export interface History {
  log: EditLog;
  index: number;
}

export type OutputFormat = 'image/png' | 'image/jpeg' | 'image/webp';

export interface OutputOptions {
  format: OutputFormat;
  /** 0..1, lossy formats only. Default 0.9. */
  quality?: number;
  /** JPEG only. Default false. */
  progressive?: boolean;
  /** JPEG only. Default '4:2:0'. */
  chromaSubsampling?: '4:2:0' | '4:4:4';
  /** WebP only. V1 always encodes lossless. */
  lossless?: boolean;
  /** Opaque colour that alpha is flattened onto for JPEG, 0..255 each. Default white. */
  background?: [r: number, g: number, b: number];
}

export interface RenderOptions {
  output: OutputOptions;
  /**
   * `truth` (default) requires the buffer to have the logical source
   * dimensions. `preview` accepts a working copy and scales lengths accordingly.
   */
  mode?: 'truth' | 'preview';
  /** Render only `ops[0..upTo)`. Defaults to all ops. */
  upTo?: number;
  signal?: AbortSignal;
  /** Pre-loaded core. Servers pass this to reuse one instance across requests. */
  wasm?: import('@sealpixel/wasm').SealpixelWasm;
  /** Plugins that interpret the log's ops. Required when the log has ops. */
  registry?: import('./registry.js').Registry;
  /** Supplies fonts and images referenced by the log. */
  assets?: import('./assets.js').AssetResolver;
  /**
   * Store `canonicalJson({ log, index })` in the file's metadata so it can be
   * reopened with `readEmbeddedState`. Off by default: the log may contain
   * text the user does not want to ship.
   */
  embedEditLog?: boolean;
  /**
   * Also return a render manifest: the source hash, the edit log, the plan,
   * this renderer's identity and the hash of the rendered pixels. Off by
   * default, because the pixel hash reads the whole rendered buffer once.
   */
  manifest?: boolean;
  /**
   * sha256 of the original's bytes, for the manifest, when `source` is a
   * buffer that was decoded elsewhere. Required then, because the log's
   * `source.hash` is a claim about bytes this call never sees. Ignored when
   * `source` is bytes, which are hashed here.
   */
  sourceHash?: string;
}

export interface RenderResult {
  /** Backed by a plain `ArrayBuffer`, so it is a `BlobPart`. */
  bytes: Uint8Array<ArrayBuffer>;
  mimeType: OutputFormat;
  width: number;
  height: number;
  /** sha256 of `bytes`, computed inside the core. */
  hash: string;
  /** Version of the core that produced the bytes. */
  coreVersion: string;
  timings: Record<string, number>;
  /** Present when `manifest: true` was asked for. */
  manifest?: import('./manifest.js').RenderManifest;
}

export type RenderSource = Uint8Array | RgbaBuffer;
