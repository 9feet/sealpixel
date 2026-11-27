import {
  type AnyPlugin,
  canonicalJson,
  compile,
  configurePlugins,
  createRegistry,
  type EditLog,
  estimateMemoryMB,
  fromCoreOutput,
  type OutputOptions,
  type PluginOptionsMap,
  parseRenderManifest,
  type Registry,
  type RenderManifest,
  readImageSize,
  render,
  SealpixelError,
} from '@sealpixel/core';
import { type LoadOptions, loadSealpixelWasm, type SealpixelWasm } from '@sealpixel/wasm';
import {
  type AssetBytes,
  assetDeclarations,
  passedAssetResolver,
  verifiedAssets,
} from './assets.js';

export interface RenderLimits {
  /** Largest original, in megapixels, read from the header before any decode. Default 80. */
  maxMegapixels?: number;
  /** Largest original, in bytes. Default 100e6. */
  maxBytes?: number;
  /** Largest edit log, in UTF-8 bytes of its canonical JSON. Default 2e6. */
  maxLogBytes?: number;
  /** Most assets passed to one `render()` or `verify()` call. Default 1000, the most a log can declare. */
  maxAssets?: number;
  /** Largest sum of the asset bytes passed to one `render()` or `verify()` call. Default 100e6. */
  maxAssetBytes?: number;
  /**
   * Most renders that wait for the core, across every renderer of the process.
   * A render above it rejects at once with `BUSY`. Default: no limit.
   */
  maxQueuedRenders?: number;
}

export interface RendererOptions {
  /** The plugins that interpret the log. Register the same list as the editor. */
  plugins: readonly AnyPlugin[];
  /** `{ pluginId: partialOptions }` applied through `configurePlugins`. Mirror the editor's. */
  pluginOptions?: PluginOptionsMap;
  /**
   * Fonts and images that every render can use, for example the plugins'
   * fonts. The renderer loads no asset itself.
   */
  assets?: readonly AssetBytes[];
  limits?: RenderLimits;
  /** Reject an original whose sha256 differs from `log.source.hash`, when the log has one. Default true. */
  verifySourceHash?: boolean;
  /**
   * Where the WebAssembly binary comes from. Omit it when `@sealpixel/wasm` is
   * installed in `node_modules`. A bundle passes `{ module: <path to sealpixel_core_bg.wasm> }`.
   */
  wasm?: LoadOptions;
}

export interface RenderInput {
  /** The original, byte for byte: the file the editor loaded. */
  original: Uint8Array;
  /** The edit log from the editor's `getEditLog().log`. Untrusted: it is parsed and checked. */
  editLog: unknown;
  /** Render `ops[0..upTo)`: the `index` from `getEditLog()`. Default: every op. */
  upTo?: number;
  /** Default `{ format: 'image/png' }`. */
  output?: OutputOptions;
  /** Fonts and images of this log only, for example uploaded stickers. They win over `createRenderer`'s. */
  assets?: readonly AssetBytes[];
  /** Store `{ log, index }` in the file's metadata. Default false. */
  embedEditLog?: boolean;
  /** Also return the render manifest, for `verify()`. Default false. */
  manifest?: boolean;
  signal?: AbortSignal;
}

export interface RenderOutput {
  /** The encoded file, backed by a plain `ArrayBuffer`, so it is a `BlobPart`. */
  bytes: Uint8Array<ArrayBuffer>;
  /** A stream over `bytes`. The file is complete before the stream starts, so it saves no memory. */
  stream(): ReadableStream<Uint8Array>;
  /** sha256 of `bytes`, computed inside the core. */
  hash: string;
  width: number;
  height: number;
  mimeType: OutputOptions['format'];
  /** Milliseconds per step: `check`, `decode`, `render`, `encode`, `total`. */
  timings: Record<string, number>;
  /** The render manifest, when `manifest: true` was passed. */
  manifest?: RenderManifest;
}

export interface VerifyInput {
  /** The manifest a render returned, as stored. Untrusted: it is validated. */
  manifest: unknown;
  /** The original, byte for byte. */
  original: Uint8Array;
  /** The rendered file, when it should be checked too. */
  output?: Uint8Array;
  /** The fonts and images the render was given per request, if any. They win over `createRenderer`'s. */
  assets?: readonly AssetBytes[];
  signal?: AbortSignal;
}

export interface VerifyCheck {
  ok: boolean;
  /** One line a person can read: what was compared, and what differed. */
  detail: string;
}

export interface VerifyReport {
  /** Every check except `renderer` passed. */
  verified: boolean;
  checks: {
    /** The original hashes as the manifest says, and decodes to the log's size. */
    source: VerifyCheck;
    /** The log hashes as the manifest says and parses with the registered plugins. */
    editLog: VerifyCheck;
    /** The registered plugin versions equal the ones the log was compiled with. */
    plugins: VerifyCheck;
    /** This build equals the manifest's. Informative: it does not decide `verified`. */
    renderer: VerifyCheck;
    /** Rendering the log on the original again gives the manifest's pixel hash. */
    pixels: VerifyCheck;
    /** The given file decodes to the pixels of the same encoding of the new render. */
    output?: VerifyCheck & { bytesIdentical: boolean };
  };
  manifest: RenderManifest;
}

export interface Renderer {
  /** Runs every check, then renders. Every failure is a `SealpixelError`. */
  render(input: RenderInput): Promise<RenderOutput>;
  /**
   * Renders the manifest's log on the original again and compares, check by
   * check. A failed check is a `false` in the report. It throws only for what
   * makes the attempt impossible: a manifest it cannot read, an original it
   * cannot decode or that is over a limit, or an abort.
   */
  verify(input: VerifyInput): Promise<VerifyReport>;
}

const FORMATS: ReadonlySet<string> = new Set(['image/png', 'image/jpeg', 'image/webp']);

/**
 * Creates a renderer: original bytes and edit log in, rendered file out.
 * Create it once per process. It builds the registry once and loads the
 * WebAssembly core once, on the first render.
 */
export function createRenderer(options: RendererOptions): Renderer {
  const plugins = configurePlugins(options.plugins, options.pluginOptions);
  const registry: Registry = createRegistry(plugins);
  let wasmPromise: Promise<SealpixelWasm> | null = null;
  const loadWasm = (): Promise<SealpixelWasm> => {
    wasmPromise ??= loadSealpixelWasm(options.wasm).catch((error: unknown) => {
      wasmPromise = null;
      throw error;
    });
    return wasmPromise;
  };
  const limits = {
    maxMegapixels: options.limits?.maxMegapixels ?? 80,
    maxBytes: options.limits?.maxBytes ?? 100e6,
    maxLogBytes: options.limits?.maxLogBytes ?? 2e6,
    maxAssets: options.limits?.maxAssets ?? 1000,
    maxAssetBytes: options.limits?.maxAssetBytes ?? 100e6,
    maxQueuedRenders: options.limits?.maxQueuedRenders ?? Number.POSITIVE_INFINITY,
  };
  const verifySourceHash = options.verifySourceHash ?? true;
  const shared = new Map((options.assets ?? []).map((a) => [a.id, a.bytes]));
  // The bytes given here are hashed once per renderer, the bytes given to
  // render() once per render.
  const sharedBytes = new Set(shared.values());
  const sharedHashes = new WeakMap<Uint8Array, string>();
  const pluginDeclarations = assetDeclarations(plugins);

  /**
   * The render, with what the caller already knows about the input: `verify`
   * has hashed the original once and passes the hash on.
   */
  async function renderKnowing(
    input: RenderInput,
    known: { sourceHash?: string } = {},
  ): Promise<RenderOutput> {
    const started = now();
    throwIfAborted(input.signal);
    const { original } = input;
    if (!(original instanceof Uint8Array)) {
      throw new SealpixelError('INVALID_REQUEST', 'original must be a Uint8Array');
    }

    // 1. The byte limit.
    if (original.byteLength > limits.maxBytes) {
      throw new SealpixelError(
        'TOO_LARGE',
        `${original.byteLength} bytes exceed ${limits.maxBytes}`,
      );
    }
    // 2. The pixel count from the header, before any decode.
    const size = readImageSize(original);
    const megapixels = (size.width * size.height) / 1e6;
    if (megapixels > limits.maxMegapixels) {
      throw new SealpixelError(
        'TOO_LARGE',
        `${megapixels.toFixed(1)} MP exceed ${limits.maxMegapixels} MP (needs about ${estimateMemoryMB(size.width, size.height)} MB)`,
      );
    }
    // 3. The log size.
    if (input.editLog === undefined) {
      throw new SealpixelError('INVALID_REQUEST', 'editLog is required');
    }
    let logBytes: number;
    try {
      logBytes = new TextEncoder().encode(canonicalJson(input.editLog)).byteLength;
    } catch (error) {
      throw new SealpixelError('INVALID_EDIT_LOG', `edit log is not JSON: ${String(error)}`);
    }
    if (logBytes > limits.maxLogBytes) {
      throw new SealpixelError(
        'TOO_LARGE',
        `edit log of ${logBytes} bytes exceeds ${limits.maxLogBytes}`,
      );
    }
    // 4. The assets of this request. The ones given to createRenderer are the
    // host's own and have no limit.
    const requestAssets = input.assets ?? [];
    if (requestAssets.length > limits.maxAssets) {
      throw new SealpixelError(
        'TOO_LARGE',
        `${requestAssets.length} assets exceed ${limits.maxAssets}`,
      );
    }
    let assetBytes = 0;
    for (const a of requestAssets) assetBytes += a.bytes.byteLength;
    if (assetBytes > limits.maxAssetBytes) {
      throw new SealpixelError(
        'TOO_LARGE',
        `assets of ${assetBytes} bytes exceed ${limits.maxAssetBytes}`,
      );
    }
    // 5. Parse: schema, known plugins, per-op option checks.
    const log = registry.parseEditLog(input.editLog);
    const upTo = input.upTo ?? log.ops.length;
    if (!Number.isInteger(upTo) || upTo < 0 || upTo > log.ops.length) {
      throw new SealpixelError(
        'INVALID_REQUEST',
        `upTo must be an integer from 0 to ${log.ops.length}, got ${upTo}`,
      );
    }
    const output = input.output ?? { format: 'image/png' };
    if (!FORMATS.has(output.format)) {
      throw new SealpixelError(
        'INVALID_REQUEST',
        `output.format must be image/png, image/jpeg or image/webp, got ${String(output.format)}`,
      );
    }
    const wasm = await loadWasm();
    // The assets of this render, and the original. Hashing needs no decode,
    // so it runs here, once per byte array.
    const passed = new Map(shared);
    for (const a of requestAssets) passed.set(a.id, a.bytes);
    const declarations = log.assets?.length ? assetDeclarations(plugins, log) : pluginDeclarations;
    const renderHashes = new WeakMap<Uint8Array, string>();
    if (known.sourceHash !== undefined) renderHashes.set(original, known.sourceHash);
    const hashOf = (bytes: Uint8Array): string => {
      const cache = sharedBytes.has(bytes) ? sharedHashes : renderHashes;
      let hash = cache.get(bytes);
      if (hash === undefined) {
        hash = wasm.sha256Hex(bytes);
        cache.set(bytes, hash);
      }
      return hash;
    };
    // 6. The original the log was written against.
    if (verifySourceHash && log.source.hash !== undefined) {
      const hash = hashOf(original);
      if (hash !== log.source.hash) {
        throw new SealpixelError(
          'SOURCE_MISMATCH',
          `edit log source hash ${log.source.hash} does not match the original ${hash}`,
        );
      }
    }
    const toPut = verifiedAssets(passed, declarations, hashOf);
    const assets = passedAssetResolver(passed, declarations, hashOf);
    const checkMs = now() - started;

    // One render at a time holds a decoded image: a queued render holds only
    // its encoded bytes.
    const { result, decodeMs } = await exclusive(limits.maxQueuedRenders, async () => {
      throwIfAborted(input.signal);
      // 7. The size. Orientation may swap width and height, so the decoded
      // size is authoritative. The render reuses this decode.
      const t0 = now();
      const image = tryCore(() => wasm.decode(original));
      const decodeMs = now() - t0;
      if (image.width !== log.source.width || image.height !== log.source.height) {
        throw new SealpixelError(
          'SOURCE_MISMATCH',
          `edit log expects ${log.source.width}x${log.source.height}, the original is ${image.width}x${image.height}`,
        );
      }
      // 8. The final state against the configured options.
      const violations = registry.validateDocument(compile(log, registry, upTo), log.source);
      if (violations.length > 0) {
        throw new SealpixelError(
          'OPTION_VIOLATION',
          violations.map((v) => `${v.plugin}: ${v.message}`).join('; '),
          violations,
        );
      }
      // 9. Render. The core keeps assets by id for the life of the instance.
      // Start empty and put every passed asset, so this render uses only its
      // own bytes and the pipeline runs once. The resolver then only reports
      // an asset that is missing or has another hash. Clear them again after
      // the render, also after a failure, so no request's bytes stay in the
      // core while the process waits for the next render.
      wasm.assetClear();
      try {
        for (const [id, bytes] of toPut) wasm.assetPut(id, bytes);
        const result = await render(image, log, {
          output,
          registry,
          wasm,
          upTo,
          assets,
          ...(input.embedEditLog ? { embedEditLog: true } : {}),
          ...(input.manifest ? { manifest: true, sourceHash: hashOf(original) } : {}),
          ...(input.signal ? { signal: input.signal } : {}),
        });
        return { result, decodeMs };
      } finally {
        wasm.assetClear();
      }
    });
    const { bytes } = result;
    const { render: renderMs = 0, encode: encodeMs = 0 } = result.timings;
    return {
      bytes,
      stream: () =>
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(bytes);
            controller.close();
          },
        }),
      hash: result.hash,
      width: result.width,
      height: result.height,
      mimeType: result.mimeType,
      timings: {
        check: checkMs,
        decode: decodeMs,
        render: renderMs,
        encode: encodeMs,
        total: now() - started,
      },
      ...(result.manifest ? { manifest: result.manifest } : {}),
    };
  }

  const api: Renderer = {
    render: (input) => renderKnowing(input),

    async verify(input) {
      throwIfAborted(input.signal);
      const { original } = input;
      if (!(original instanceof Uint8Array)) {
        throw new SealpixelError('INVALID_REQUEST', 'original must be a Uint8Array');
      }
      // The limits first, before any byte of the input is read in full.
      if (original.byteLength > limits.maxBytes) {
        throw new SealpixelError(
          'TOO_LARGE',
          `${original.byteLength} bytes exceed ${limits.maxBytes}`,
        );
      }
      const manifest = parseRenderManifest(input.manifest);
      const logText = manifest.editLog === undefined ? undefined : canonicalJson(manifest.editLog);
      const logBytes = logText === undefined ? 0 : new TextEncoder().encode(logText).byteLength;
      if (logBytes > limits.maxLogBytes) {
        throw new SealpixelError(
          'TOO_LARGE',
          `the manifest's edit log of ${logBytes} bytes exceeds ${limits.maxLogBytes}`,
        );
      }
      const wasm = await loadWasm();

      const sourceHash = wasm.sha256Hex(original);
      let source: VerifyCheck =
        sourceHash === manifest.source.hash
          ? { ok: true, detail: `sha256 ${sourceHash}` }
          : {
              ok: false,
              detail: `sha256 differs: manifest ${manifest.source.hash}, file ${sourceHash}`,
            };

      // The log: present, hashing as stated, parsing with these plugins, and
      // describing the source the manifest describes.
      let log: EditLog | null = null;
      let index = 0;
      let editLog: VerifyCheck;
      if (
        manifest.editLog === undefined ||
        manifest.editLogHash === undefined ||
        logText === undefined
      ) {
        editLog = {
          ok: false,
          detail:
            'no edit log in the manifest: it was written from a plan, which only sealpixel verify in the native CLI reads',
        };
      } else {
        index = manifest.editLog.index;
        const logHash = wasm.sha256Hex(new TextEncoder().encode(logText));
        if (logHash !== manifest.editLogHash) {
          editLog = {
            ok: false,
            detail: `the log hashes to ${logHash}, the manifest says ${manifest.editLogHash}`,
          };
        } else {
          try {
            const parsed = registry.parseEditLog(manifest.editLog.log);
            if (index > parsed.ops.length) {
              editLog = {
                ok: false,
                detail: `index ${index} is beyond the ${parsed.ops.length} ops`,
              };
            } else if (
              parsed.source.width !== manifest.source.width ||
              parsed.source.height !== manifest.source.height
            ) {
              editLog = {
                ok: false,
                detail: `the log is for ${parsed.source.width} x ${parsed.source.height}, the manifest says ${manifest.source.width} x ${manifest.source.height}`,
              };
            } else {
              log = parsed;
              editLog = {
                ok: true,
                detail: `sha256 ${logHash}, ${parsed.ops.length} ops, index ${index}`,
              };
            }
          } catch (error) {
            editLog = { ok: false, detail: `the log does not parse: ${String(error)}` };
          }
        }
      }

      const versions = registry.pluginVersions();
      const differing = [...new Set([...Object.keys(versions), ...Object.keys(manifest.plugins)])]
        .sort()
        .filter((id) => versions[id] !== manifest.plugins[id])
        .map((id) => `${id} ${manifest.plugins[id] ?? '-'} here ${versions[id] ?? '-'}`);
      const plugins: VerifyCheck = {
        ok: differing.length === 0,
        detail: differing.length === 0 ? 'same versions' : differing.join(', '),
      };

      // Two builds are the same only when both hashes are known and equal; a
      // missing hash is never a match.
      const identity = wasm.identity();
      const hashesKnown = identity.binarySha256 !== null && manifest.renderer.binarySha256 !== null;
      const same =
        hashesKnown &&
        identity.kind === manifest.renderer.kind &&
        identity.version === manifest.renderer.version &&
        identity.binarySha256 === manifest.renderer.binarySha256;
      const renderer: VerifyCheck = {
        ok: same,
        detail: same
          ? `${identity.kind} ${identity.version}, same build`
          : hashesKnown
            ? `manifest ${manifest.renderer.kind} ${manifest.renderer.version} ${manifest.renderer.binarySha256}, this build ${identity.kind} ${identity.version} ${identity.binarySha256}`
            : `manifest ${manifest.renderer.kind} ${manifest.renderer.version}, this build ${identity.kind} ${identity.version}, a binary hash is unknown`,
      };

      // The render again, through the same path and checks as render(). A
      // check that render() fails is a failed check here, not an error; only
      // what makes the render impossible to attempt (limits, decoding, an
      // abort) is thrown.
      let pixels: VerifyCheck;
      let outputCheck: (VerifyCheck & { bytesIdentical: boolean }) | undefined;
      let rendered: RenderOutput | null = null;
      if (!source.ok || log === null) {
        pixels = { ok: false, detail: 'not rendered: the source or the log differs' };
      } else {
        try {
          rendered = await renderKnowing(
            {
              original,
              editLog: log,
              upTo: index,
              output: fromCoreOutput(manifest.output.options),
              ...(manifest.output.embedEditLog ? { embedEditLog: true } : {}),
              ...(input.assets ? { assets: input.assets } : {}),
              manifest: true,
              ...(input.signal ? { signal: input.signal } : {}),
            },
            { sourceHash },
          );
          const pixelHash = rendered.manifest?.output.pixelHash ?? '';
          pixels =
            pixelHash === manifest.output.pixelHash
              ? { ok: true, detail: `sha256 ${pixelHash}` }
              : {
                  ok: false,
                  detail: `differ: manifest ${manifest.output.pixelHash}, render ${pixelHash}`,
                };
        } catch (error) {
          const failed = error instanceof SealpixelError ? error : null;
          if (failed?.name === 'SOURCE_MISMATCH') {
            source = { ok: false, detail: failed.message };
            pixels = { ok: false, detail: 'not rendered: the source differs' };
          } else if (
            failed &&
            ['OPTION_VIOLATION', 'INVALID_EDIT_LOG', 'UNKNOWN_PLUGIN', 'MISSING_ASSET'].includes(
              failed.name,
            )
          ) {
            pixels = { ok: false, detail: `not rendered: ${failed.name}: ${failed.message}` };
          } else {
            throw error;
          }
        }
      }
      if (input.output !== undefined && rendered !== null) {
        const file = input.output;
        // The file is input too: the same limits as for an original, before
        // any byte of it is hashed, and the decode under the same lock, so a
        // decoded image never sits beside a concurrent render.
        const overLimit = (): string | null => {
          if (file.byteLength > limits.maxBytes) {
            return `${file.byteLength} bytes exceed ${limits.maxBytes}`;
          }
          try {
            const size = readImageSize(file);
            const megapixels = (size.width * size.height) / 1e6;
            if (megapixels > limits.maxMegapixels) {
              return `${megapixels.toFixed(1)} MP exceed ${limits.maxMegapixels} MP`;
            }
          } catch (error) {
            return `the file does not decode: ${String(error)}`;
          }
          return null;
        };
        const limit = overLimit();
        const bytesIdentical = limit === null && wasm.sha256Hex(file) === manifest.output.byteHash;
        const done = rendered;
        const compared = limit
          ? { file: null, ours: null }
          : await exclusive(Number.POSITIVE_INFINITY, async () => {
              // What a viewer sees: both files decoded. A lossy encoder changes
              // pixels, so the file is held against the same encoding of the
              // same render, never against the raw pixels.
              let fileHash: string | null = null;
              try {
                fileHash = wasm.pixelHash(wasm.decode(file));
              } catch {
                fileHash = null;
              }
              return { file: fileHash, ours: wasm.pixelHash(wasm.decode(done.bytes)) };
            });
        const pixelsIdentical = compared.file !== null && compared.file === compared.ours;
        outputCheck = {
          ok: pixelsIdentical,
          bytesIdentical,
          detail: limit
            ? `not compared: ${limit}`
            : compared.file === null
              ? 'the file does not decode'
              : pixelsIdentical
                ? bytesIdentical
                  ? 'pixels identical, bytes identical'
                  : 'pixels identical, bytes differ (metadata or a signature added after the render)'
                : 'pixels differ',
        };
      } else if (input.output !== undefined) {
        outputCheck = {
          ok: false,
          bytesIdentical: false,
          detail: 'not compared: nothing was rendered',
        };
      }

      const checks: VerifyReport['checks'] = {
        source,
        editLog,
        plugins,
        renderer,
        pixels,
        ...(outputCheck ? { output: outputCheck } : {}),
      };
      return {
        verified: source.ok && editLog.ok && plugins.ok && pixels.ok && (outputCheck?.ok ?? true),
        checks,
        manifest,
      };
    },
  };
  return api;
}

/**
 * Every renderer in a process shares one core instance and its asset table.
 * The decode and the render run one after another, so no render clears or
 * puts assets while another one uses them, and only one decoded image exists
 * at a time. The core is single-threaded, so this costs no throughput.
 */
let queue: Promise<unknown> = Promise.resolve();
/** The calls in the queue: the one that runs and the ones that wait. */
let queued = 0;
/**
 * Runs `fn` after every call queued before it. When one call runs, the others
 * wait, and each waiting call holds its encoded input. A call that would make
 * more than `maxWaiting` calls wait rejects at once with `BUSY`.
 */
function exclusive<T>(maxWaiting: number, fn: () => Promise<T>): Promise<T> {
  // With `queued` calls ahead, one runs and `queued - 1` wait. This call
  // would make `queued` waiting calls.
  if (queued > maxWaiting) {
    return Promise.reject(
      new SealpixelError(
        'BUSY',
        `the render queue is full: maxQueuedRenders is ${maxWaiting}; retry later`,
      ),
    );
  }
  queued += 1;
  const run = queue.then(fn).finally(() => {
    queued -= 1;
  });
  queue = run.catch(() => undefined);
  return run;
}

function tryCore<T>(fn: () => T): T {
  try {
    return fn();
  } catch (error) {
    throw SealpixelError.from(error);
  }
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new SealpixelError('ABORTED', 'render aborted');
}

function now(): number {
  return typeof performance === 'undefined' ? Date.now() : performance.now();
}
