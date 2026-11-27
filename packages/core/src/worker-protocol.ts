/**
 * Messages between `WorkerRenderer` (main thread) and `startSealpixelWorker`.
 * Buffers travel as transferables; everything else is structured-cloned.
 */
import type { RgbaBuffer } from '@sealpixel/wasm';
import type { Geometry } from './plan.js';
import type {
  ExportRequest,
  ExportResult,
  LoadedSource,
  RendererLoadOptions,
  RenderRequest,
} from './renderer-core.js';
import type { SourceDescriptor } from './types.js';

export type WorkerRequest =
  | { id: number; type: 'init' }
  | { id: number; type: 'load'; bytes: Uint8Array; sourceId: string; options?: RendererLoadOptions }
  | { id: number; type: 'loadWorkingCopy'; workingCopy: RgbaBuffer; descriptor: SourceDescriptor }
  | { id: number; type: 'loadWorkingCopyEncoded'; bytes: Uint8Array; descriptor: SourceDescriptor }
  | { id: number; type: 'render'; req: Omit<RenderRequest, 'signal'> }
  | { id: number; type: 'export'; req: ExportRequest }
  | {
      id: number;
      type: 'geometry';
      log: RenderRequest['log'];
      target: 'workingCopy' | 'full';
      upTo?: number;
    }
  | { id: number; type: 'unload' }
  | { id: number; type: 'asset'; assetId: string; bytes: Uint8Array }
  | { id: number; type: 'abort'; target: number };

export type WorkerResponse =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: { name: string; message: string; details?: unknown } };

export type ResultOf = {
  init: { coreVersion: string; plugins: Record<string, number> };
  load: LoadedSource;
  loadWorkingCopy: LoadedSource;
  loadWorkingCopyEncoded: LoadedSource;
  render: RgbaBuffer;
  export: ExportResult;
  geometry: Geometry;
  unload: undefined;
  asset: undefined;
  abort: undefined;
};

/**
 * Minimal transport both sides need. Web Workers (`self`, `Worker`) and
 * Node's `MessagePort` satisfy it directly or through a small adapter.
 */
export interface Transport {
  postMessage(message: unknown, transfer?: ArrayBuffer[]): void;
  onMessage(handler: (message: unknown) => void): void;
  /**
   * Reports that the other side can no longer answer, for example a worker
   * script that failed or a message that could not be deserialized. Optional:
   * a transport without it never reports a failure.
   */
  onError?(handler: (reason: string) => void): void;
  close?(): void;
}

/** Adapter for a `Worker` or `DedicatedWorkerGlobalScope`. */
export function webTransport(target: {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  addEventListener(type: string, listener: (event: MessageEvent) => void): void;
  terminate?(): void;
  close?(): void;
}): Transport {
  return {
    postMessage: (m, transfer) => target.postMessage(m, transfer ?? []),
    onMessage: (handler) => target.addEventListener('message', (e) => handler(e.data)),
    onError: (handler) => {
      const report = (event: Event) => {
        const message = (event as { message?: unknown }).message;
        handler(typeof message === 'string' && message ? `${event.type}: ${message}` : event.type);
      };
      target.addEventListener('error', report);
      target.addEventListener('messageerror', report);
    },
    close: () => {
      target.terminate?.();
      target.close?.();
    },
  };
}

/** Buffers inside a message that can be transferred instead of copied. */
export function transferablesOf(value: unknown): ArrayBuffer[] {
  const out: ArrayBuffer[] = [];
  const visit = (v: unknown) => {
    if (
      v instanceof Uint8Array &&
      v.buffer instanceof ArrayBuffer &&
      v.byteOffset === 0 &&
      v.byteLength === v.buffer.byteLength
    ) {
      out.push(v.buffer);
    } else if (v && typeof v === 'object' && !(v instanceof Uint8Array)) {
      for (const inner of Object.values(v as Record<string, unknown>)) visit(inner);
    }
  };
  visit(value);
  return out;
}
