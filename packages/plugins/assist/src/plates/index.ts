/**
 * `@sealpixel/plugin-assist/plates` — a licence-plate detector for the assist
 * tool, on onnxruntime-web. Importing this module costs nothing: the runtime
 * is imported and the model fetched on the first `detect`, inside a worker
 * where one exists. Nothing is bundled from `onnxruntime-web` until then.
 *
 *   editor.tools = { assist: createAssistTool(createPlateDetector()) };
 *   editor.pluginOptions = {
 *     assist: { model: { url: '/models/plate.onnx', sha256 }, wasmPaths: '/ort/' },
 *   };
 *
 * The host serves the model and the runtime's .wasm files itself; the SDK
 * ships no weights.
 */
import type { RgbaBuffer } from '@sealpixel/core';
import type { AssistOptions, Detection, Detector } from '../index.js';
import { type EngineConfig, type OrtLoader, PlateEngine, PlateError, raceAbort } from './engine.js';
import type { WorkerResponse } from './worker.js';

/** A request before the worker backend stamps its id; `Omit` over the union would collapse it. */
type Outgoing = { type: 'init'; config: EngineConfig } | { type: 'detect'; image: RgbaBuffer };

export {
  decode,
  type EngineConfig,
  PlateEngine,
  PlateError,
  type PlateErrorName,
} from './engine.js';
export { iou, letterboxGeometry, letterboxPixels, resizeArea, unletterbox } from './letterbox.js';

export interface PlateDetectorOptions {
  /** Model input side when the options name none; the open-image-models exports are 256, 384 or 512. */
  inputSize?: number;
  /** Run on the calling thread even where workers exist. */
  inline?: boolean;
  /** Replaces the dynamic import of onnxruntime-web, for tests and custom builds. */
  loader?: OrtLoader;
}

/**
 * A `Detector` that reads its model location from the assist options at call
 * time. The engine is created once per option set; changing `model` or
 * `wasmPaths` starts a fresh one, and so does the next detection after a
 * failed or abandoned model load.
 */
export function createPlateDetector(opts: PlateDetectorOptions = {}): Detector {
  const inputSize = opts.inputSize ?? 384;
  let backend: Backend | null = null;
  let backendKey = '';

  return {
    async detect(image: RgbaBuffer, ctx: { signal: AbortSignal; options: AssistOptions }) {
      const config = configFrom(ctx.options, ctx.options.model?.inputSize ?? inputSize);
      const key = JSON.stringify(config);
      if (!backend || backendKey !== key || !backend.usable) {
        backend?.dispose();
        backend =
          !opts.inline && typeof Worker !== 'undefined' && !opts.loader
            ? new WorkerBackend(config)
            : new InlineBackend(config, opts.loader);
        backendKey = key;
      }
      return backend.detect(image, ctx.signal);
    },
  };
}

function configFrom(options: AssistOptions, inputSize: number): EngineConfig {
  if (!options.model) {
    throw new PlateError(
      'MODEL_UNAVAILABLE',
      'assist options carry no model: set model.url and model.sha256',
    );
  }
  if (!options.wasmPaths) {
    throw new PlateError(
      'DETECTOR_UNAVAILABLE',
      'assist options carry no wasmPaths for the runtime',
    );
  }
  // Absolute on the main thread: a worker would resolve a relative path against its own script.
  const base = typeof location !== 'undefined' ? location.href : undefined;
  return {
    modelUrl: new URL(options.model.url, base).href,
    modelSha256: options.model.sha256.toLowerCase(),
    wasmPaths: new URL(options.wasmPaths, base).href,
    inputSize,
  };
}

interface Backend {
  detect(image: RgbaBuffer, signal: AbortSignal): Promise<Detection[]>;
  dispose(): void;
  /** False when the backend cannot detect any more and the detector must replace it. */
  readonly usable: boolean;
}

class InlineBackend implements Backend {
  private readonly engine: PlateEngine;
  // The engine resets a failed load on its own.
  readonly usable = true;
  constructor(config: EngineConfig, loader?: OrtLoader) {
    this.engine = new PlateEngine(config, loader);
  }
  detect(image: RgbaBuffer, signal: AbortSignal): Promise<Detection[]> {
    return this.engine.detect(image, signal);
  }
  dispose(): void {
    this.engine.dispose();
  }
}

/** Runs the engine in a dedicated worker; an abort rejects the caller and drops the late result. */
class WorkerBackend implements Backend {
  private readonly worker: Worker;
  private readonly pending = new Map<
    number,
    { resolve: (v: Detection[]) => void; reject: (e: Error) => void }
  >();
  private nextId = 1;
  private readonly ready: Promise<void>;
  private loaded = false;
  private spent = false;
  /** Set once the worker is gone or broken: every call rejects with it. */
  private closed: Error | null = null;

  constructor(config: EngineConfig) {
    this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    this.worker.addEventListener('message', (e: MessageEvent<WorkerResponse>) => {
      const entry = this.pending.get(e.data.id);
      if (!entry) return;
      this.pending.delete(e.data.id);
      if (e.data.ok) entry.resolve(e.data.result ?? []);
      else entry.reject(rehydrate(e.data.error));
    });
    this.worker.addEventListener('error', (e) => {
      // A worker that raised an error at the top level is not trusted with another request.
      this.close(new PlateError('DETECTOR_UNAVAILABLE', e.message || 'detector worker failed'));
    });
    this.ready = this.call({ type: 'init', config }).then(
      () => {
        this.loaded = true;
      },
      (error) => {
        this.spent = true;
        throw error;
      },
    );
    // detect() reports the rejection; this only keeps it from counting as unhandled.
    this.ready.catch(() => {});
  }

  /** A failed load, or one a caller stopped waiting for, is not retried in this worker. */
  get usable(): boolean {
    return !this.spent;
  }

  async detect(image: RgbaBuffer, signal: AbortSignal): Promise<Detection[]> {
    if (!this.loaded) {
      try {
        // The worker cannot see the signal: race the load against it instead.
        await raceAbort(this.ready, signal);
      } catch (error) {
        // A load that hangs keeps hanging in this worker; the next detection starts a new one.
        if (!this.loaded) this.spent = true;
        throw error;
      }
    }
    signal.throwIfAborted();
    // A copy: the caller keeps its pixels, the worker gets its own.
    const copy: RgbaBuffer = { ...image, data: new Uint8Array(image.data) };
    const result = this.call({ type: 'detect', image: copy }, [copy.data.buffer]);
    return new Promise<Detection[]>((resolve, reject) => {
      const onAbort = () => reject(signal.reason ?? new DOMException('aborted', 'AbortError'));
      signal.addEventListener('abort', onAbort, { once: true });
      result.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
    });
  }

  dispose(): void {
    this.worker.terminate();
    // The worker answers nothing after terminate: settle every waiting call now.
    this.close(new DOMException('the detector was replaced or disposed', 'AbortError'));
  }

  private close(error: Error): void {
    this.spent = true;
    this.closed ??= error;
    for (const entry of this.pending.values()) entry.reject(error);
    this.pending.clear();
  }

  private call(req: Outgoing, transfer: Transferable[] = []): Promise<Detection[]> {
    if (this.closed) return Promise.reject(this.closed);
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ ...req, id }, transfer);
    });
  }
}

function rehydrate(error: { name: string; message: string }): Error {
  const names = ['DETECTOR_UNAVAILABLE', 'MODEL_UNAVAILABLE', 'MODEL_MISMATCH'] as const;
  const name = names.find((n) => n === error.name);
  return name ? new PlateError(name, error.message) : new Error(error.message);
}
