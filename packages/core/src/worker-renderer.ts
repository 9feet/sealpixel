import type { RgbaBuffer } from '@sealpixel/wasm';
import { SealpixelError, type SealpixelErrorCode } from './errors.js';
import type { Renderer } from './renderer.js';
import type { RendererLoadOptions, RenderRequest } from './renderer-core.js';
import type { SourceDescriptor } from './types.js';
import {
  type ResultOf,
  type Transport,
  type WorkerRequest,
  type WorkerResponse,
  webTransport,
} from './worker-protocol.js';

/** Distributive `Omit<R, 'id'>` over a union. */
type WithoutId<R> = R extends { id: number } ? Omit<R, 'id'> : never;

/** Talks to a worker started with `startSealpixelWorker`. */
export class WorkerRenderer implements Renderer {
  private readonly transport: Transport;
  private nextId = 1;
  private readonly pending = new Map<
    number,
    { resolve: (v: unknown) => void; reject: (e: Error) => void }
  >();
  /** Set once the worker cannot answer any more. Every call then fails with it at once. */
  private failure: SealpixelError | null = null;

  /** Accepts a Web `Worker` or any `Transport`. */
  constructor(worker: Worker | Transport) {
    this.transport = 'onMessage' in worker ? worker : webTransport(worker as Worker);
    this.transport.onMessage((message) => this.receive(message as WorkerResponse));
    // Without this, a worker that fails leaves every pending call waiting forever.
    this.transport.onError?.((reason) => {
      if (this.failure) return;
      this.fail(new SealpixelError('KERNEL_FAILED', `the render worker failed (${reason})`));
    });
  }

  init() {
    return this.call<'init'>({ type: 'init' });
  }
  load(bytes: Uint8Array, id: string, options?: RendererLoadOptions) {
    return this.call<'load'>({
      type: 'load',
      bytes,
      sourceId: id,
      ...(options ? { options } : {}),
    });
  }
  loadWorkingCopy(workingCopy: RgbaBuffer, descriptor: SourceDescriptor) {
    return this.call<'loadWorkingCopy'>({ type: 'loadWorkingCopy', workingCopy, descriptor });
  }
  loadWorkingCopyEncoded(bytes: Uint8Array, descriptor: SourceDescriptor) {
    return this.call<'loadWorkingCopyEncoded'>({
      type: 'loadWorkingCopyEncoded',
      bytes,
      descriptor,
    });
  }
  async render(req: RenderRequest): Promise<RgbaBuffer> {
    const { signal, ...rest } = req;
    const id = this.nextId++;
    const onAbort = () => this.post({ id: this.nextId++, type: 'abort', target: id });
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      return (await this.send(id, { id, type: 'render', req: rest })) as RgbaBuffer;
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  }
  export(req: Parameters<Renderer['export']>[0]) {
    return this.call<'export'>({ type: 'export', req });
  }
  geometry(req: Parameters<Renderer['geometry']>[0]) {
    return this.call<'geometry'>({ type: 'geometry', ...req });
  }
  async unload() {
    await this.call<'unload'>({ type: 'unload' });
  }
  async putAsset(id: string, bytes: Uint8Array) {
    await this.call<'asset'>({ type: 'asset', assetId: id, bytes });
  }
  dispose() {
    if (this.failure?.name !== 'ABORTED') {
      this.fail(new SealpixelError('ABORTED', 'renderer disposed'));
    }
    this.transport.close?.();
  }

  /** Rejects every pending call with `error` and fails every later call with it. */
  private fail(error: SealpixelError): void {
    this.failure = error;
    for (const p of this.pending.values()) p.reject(error);
    this.pending.clear();
  }

  private call<T extends WorkerRequest['type']>(
    req: WithoutId<Extract<WorkerRequest, { type: T }>>,
  ): Promise<ResultOf[T]> {
    const id = this.nextId++;
    return this.send(id, { ...req, id } as WorkerRequest) as Promise<ResultOf[T]>;
  }

  private send(id: number, req: WorkerRequest): Promise<unknown> {
    return new Promise((resolve, reject) => {
      if (this.failure) {
        reject(this.failure);
        return;
      }
      this.pending.set(id, { resolve, reject });
      this.post(req);
    });
  }

  /**
   * Requests are structured-cloned, never transferred: callers keep ownership
   * of the bytes they pass in. Results travel back as transferables.
   */
  private post(req: WorkerRequest): void {
    this.transport.postMessage(req);
  }

  private receive(message: WorkerResponse): void {
    if (!message || typeof message !== 'object' || typeof message.id !== 'number') return;
    const entry = this.pending.get(message.id);
    if (!entry) return;
    this.pending.delete(message.id);
    if (message.ok) entry.resolve(message.result);
    else
      entry.reject(
        new SealpixelError(
          message.error.name as SealpixelErrorCode,
          message.error.message,
          message.error.details,
        ),
      );
  }
}
