/**
 * The part of the plate detector that touches onnxruntime-web. It runs inside
 * the worker, or on the calling thread where workers do not exist. Nothing in
 * here imports the runtime statically: `loader` brings it in on first use, so
 * a bundle that never calls `detect` never contains it.
 */
import type { Rect, RgbaBuffer } from '@sealpixel/core';
import type { Detection } from '../index.js';
import { letterboxGeometry, letterboxPixels, rgbaToNchw, unletterbox } from './letterbox.js';

export interface EngineConfig {
  modelUrl: string;
  /** Lower-case hex sha256 the fetched model must match. */
  modelSha256: string;
  /** Absolute URL of the directory holding the runtime's .wasm and .mjs files. */
  wasmPaths: string;
  /** Model input side length in pixels; the model file decides, the host states it. */
  inputSize: number;
}

/** Errors this module raises, by `name`. Hosts match on the name, not the text. */
export type PlateErrorName = 'DETECTOR_UNAVAILABLE' | 'MODEL_UNAVAILABLE' | 'MODEL_MISMATCH';

export class PlateError extends Error {
  override readonly name: PlateErrorName;
  constructor(name: PlateErrorName, message: string) {
    super(message);
    this.name = name;
  }
}

/** The slice of onnxruntime-web this engine uses; the package's own types stay out of the public .d.ts. */
export interface OrtLike {
  env: { wasm: { wasmPaths: string; numThreads: number } };
  Tensor: new (type: 'float32', data: Float32Array, dims: number[]) => TensorLike;
  InferenceSession: {
    create: (model: Uint8Array, options: { executionProviders: string[] }) => Promise<SessionLike>;
  };
}
export interface TensorLike {
  data: Float32Array | Int32Array | BigInt64Array;
  dims: readonly number[];
}
export interface SessionLike {
  inputNames: readonly string[];
  outputNames: readonly string[];
  run: (feeds: Record<string, TensorLike>) => Promise<Record<string, TensorLike>>;
  /** Frees the session's WebAssembly memory; onnxruntime-web has it on every session. */
  release?: () => Promise<void>;
}

export type OrtLoader = () => Promise<unknown>;

/** Loads the WASM build of onnxruntime-web; the host may substitute another. */
export const defaultLoader: OrtLoader = () => import('onnxruntime-web/wasm');

/** One model load, shared by every caller that waits for it. */
interface Load {
  readonly promise: Promise<void>;
  /** Owned by the load, not by any caller: one caller that stops waiting does not stop it. */
  readonly controller: AbortController;
  /** Callers with a signal that still wait; the load stops when the last one stops waiting. */
  waiters: number;
  /** Callers without a signal; they cannot stop waiting, so the load never stops for them. */
  pinned: boolean;
  settled: boolean;
}

export class PlateEngine {
  private ort: OrtLike | null = null;
  private session: SessionLike | null = null;
  private loading: Load | null = null;
  private disposed = false;
  /** Runs in progress; a session is released only when none uses it. */
  private running = 0;

  constructor(
    private readonly config: EngineConfig,
    private readonly loader: OrtLoader = defaultLoader,
  ) {}

  /**
   * Imports the runtime, fetches and verifies the model, creates the session. Once.
   * Concurrent callers share the load. `signal` stops the wait of its own caller
   * only; the load itself stops when every caller that waits for it has stopped.
   */
  init(signal?: AbortSignal): Promise<void> {
    if (this.disposed) return Promise.reject(disposedError());
    if (signal?.aborted) return Promise.reject(signal.reason);
    this.loading ??= this.startLoad();
    const load = this.loading;
    if (!signal) {
      load.pinned = true;
      return load.promise;
    }
    load.waiters++;
    return new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        reject(signal.reason);
        load.waiters--;
        if (load.settled || load.pinned || load.waiters > 0) return;
        // Nobody waits any more: stop the fetch, and let the next call start afresh.
        if (this.loading === load) this.loading = null;
        load.controller.abort(signal.reason);
      };
      signal.addEventListener('abort', onAbort, { once: true });
      load.promise
        .then(resolve, reject)
        .finally(() => signal.removeEventListener('abort', onAbort));
    });
  }

  /**
   * Releases the session. A load in progress stops, a run in progress ends
   * first. Every later call rejects.
   */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.loading && !this.loading.settled) this.loading.controller.abort(disposedError());
    this.loading = null;
    if (this.running === 0) this.releaseSession();
  }

  private releaseSession(): void {
    const session = this.session;
    this.session = null;
    this.ort = null;
    // A failed release leaves nothing for the caller to do.
    session?.release?.().catch(() => {});
  }

  private startLoad(): Load {
    const controller = new AbortController();
    const load: Load = {
      controller,
      waiters: 0,
      pinned: false,
      settled: false,
      promise: this.load(controller.signal).then(
        () => {
          load.settled = true;
        },
        (error) => {
          load.settled = true;
          // A failed init must not stick: the next call tries again.
          if (this.loading === load) this.loading = null;
          throw error;
        },
      ),
    };
    // Each caller reports the rejection; this only keeps it from counting as unhandled.
    load.promise.catch(() => {});
    return load;
  }

  private async load(signal: AbortSignal): Promise<void> {
    let ort: OrtLike;
    try {
      ort = (await this.loader()) as OrtLike;
    } catch (error) {
      throw new PlateError(
        'DETECTOR_UNAVAILABLE',
        `onnxruntime-web is not installed or failed to load: ${(error as Error).message}`,
      );
    }
    ort.env.wasm.wasmPaths = this.config.wasmPaths;
    // One thread: multi-threading needs cross-origin isolation, which few hosts have.
    ort.env.wasm.numThreads = 1;

    let bytes: Uint8Array;
    try {
      const res = await fetch(this.config.modelUrl, { signal });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      bytes = new Uint8Array(await res.arrayBuffer());
    } catch (error) {
      if (signal.aborted) throw signal.reason;
      throw new PlateError(
        'MODEL_UNAVAILABLE',
        `could not fetch the model from ${this.config.modelUrl}: ${(error as Error).message}`,
      );
    }
    const digest = await sha256Hex(bytes);
    if (digest !== this.config.modelSha256) {
      throw new PlateError(
        'MODEL_MISMATCH',
        `the model at ${this.config.modelUrl} hashes to ${digest}, not the pinned ${this.config.modelSha256}`,
      );
    }
    signal.throwIfAborted();
    const session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
    if (signal.aborted) {
      // Nobody takes this session any more: free it now.
      session.release?.().catch(() => {});
      throw signal.reason;
    }
    this.session = session;
    this.ort = ort;
  }

  async detect(image: RgbaBuffer, signal?: AbortSignal): Promise<Detection[]> {
    await this.init(signal);
    if (this.disposed) throw disposedError();
    const ort = this.ort;
    const session = this.session;
    if (!ort || !session) throw new PlateError('DETECTOR_UNAVAILABLE', 'engine did not initialise');
    signal?.throwIfAborted();

    const size = this.config.inputSize;
    const geometry = letterboxGeometry(image.width, image.height, size);
    const input = rgbaToNchw(letterboxPixels(image, geometry), size);
    signal?.throwIfAborted();

    const inputName = session.inputNames[0] as string;
    const outputName = session.outputNames[0] as string;
    this.running++;
    let out: Record<string, TensorLike>;
    try {
      out = await session.run({
        [inputName]: new ort.Tensor('float32', input, [1, 3, size, size]),
      });
    } finally {
      this.running--;
      if (this.disposed && this.running === 0) this.releaseSession();
    }
    const tensor = out[outputName];
    if (!tensor)
      throw new PlateError('DETECTOR_UNAVAILABLE', `model has no output "${outputName}"`);
    return decode(tensor, geometry, image.width, image.height);
  }
}

function disposedError(): DOMException {
  return new DOMException('the plate engine was disposed', 'AbortError');
}

/** Settles with `promise`, or rejects with the signal's reason as soon as it aborts. */
export function raceAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

/**
 * The end2end export emits rows of `batch, x1, y1, x2, y2, class, score`
 * (seven columns) or the same without the batch column, in input pixels.
 */
export function decode(
  tensor: TensorLike,
  geometry: ReturnType<typeof letterboxGeometry>,
  width: number,
  height: number,
): Detection[] {
  const cols = tensor.dims[tensor.dims.length - 1] ?? 0;
  const offset = cols === 7 ? 1 : cols === 6 ? 0 : -1;
  if (offset < 0) {
    throw new PlateError(
      'DETECTOR_UNAVAILABLE',
      `unexpected model output shape ${JSON.stringify(tensor.dims)}`,
    );
  }
  const data = tensor.data as Float32Array;
  const rows = data.length / cols;
  const detections: Detection[] = [];
  for (let r = 0; r < rows; r++) {
    const base = r * cols + offset;
    const box: [number, number, number, number] = [
      data[base] as number,
      data[base + 1] as number,
      data[base + 2] as number,
      data[base + 3] as number,
    ];
    const rect: Rect | null = unletterbox(box, geometry, width, height);
    if (rect) detections.push({ rect, score: data[base + 5] as number, label: 'plate' });
  }
  return detections;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
