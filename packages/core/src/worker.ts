/**
 * Worker entry. A consumer's worker file is one line:
 *
 * ```ts
 * import { startSealpixelWorker } from '@sealpixel/core/worker';
 * import { defaultPlugins } from '@sealpixel/plugins';
 * startSealpixelWorker({ plugins: defaultPlugins });
 * ```
 */
import { loadSealpixelWasm, type SealpixelWasm } from '@sealpixel/wasm';
import { SealpixelError } from './errors.js';
import type { AnyPlugin } from './plugin.js';
import { RendererCore, type RendererCoreOptions } from './renderer-core.js';
import {
  type Transport,
  transferablesOf,
  type WorkerRequest,
  type WorkerResponse,
  webTransport,
} from './worker-protocol.js';

export interface WorkerOptions extends Partial<Omit<RendererCoreOptions, 'plugins'>> {
  plugins: readonly AnyPlugin[];
  /** Defaults to the worker global scope. Tests pass a Node MessagePort adapter. */
  transport?: Transport;
  wasm?: SealpixelWasm | Promise<SealpixelWasm>;
}

export function startSealpixelWorker(options: WorkerOptions): { stop(): void } {
  const transport =
    options.transport ?? webTransport(globalThis as unknown as Parameters<typeof webTransport>[0]);
  const ready = Promise.resolve(options.wasm ?? loadSealpixelWasm()).then(
    (wasm) =>
      new RendererCore(wasm, {
        plugins: options.plugins,
        maxClientMegapixels: options.maxClientMegapixels ?? 16,
        workingCopyMaxSide: options.workingCopyMaxSide ?? 2048,
        ...(options.cacheEntries === undefined ? {} : { cacheEntries: options.cacheEntries }),
      }),
  );
  const aborts = new Map<number, AbortController>();

  const reply = (response: WorkerResponse) => {
    transport.postMessage(response, response.ok ? transferablesOf(response.result) : []);
  };

  transport.onMessage(async (message) => {
    const req = message as WorkerRequest;
    if (!req || typeof req !== 'object' || typeof req.id !== 'number') return;
    try {
      const core = await ready;
      const result = await handle(core, req, aborts);
      reply({ id: req.id, ok: true, result });
    } catch (error) {
      const e = SealpixelError.from(error);
      reply({
        id: req.id,
        ok: false,
        error: { name: e.name, message: e.message, details: e.details },
      });
    } finally {
      aborts.delete(req.id);
    }
  });

  return { stop: () => transport.close?.() };
}

async function handle(
  core: RendererCore,
  req: WorkerRequest,
  aborts: Map<number, AbortController>,
): Promise<unknown> {
  switch (req.type) {
    case 'init':
      return core.info();
    case 'load':
      return core.load(req.bytes, req.sourceId, req.options);
    case 'loadWorkingCopy':
      return core.loadWorkingCopy(req.workingCopy, req.descriptor);
    case 'loadWorkingCopyEncoded':
      return core.loadWorkingCopyEncoded(req.bytes, req.descriptor);
    case 'render': {
      const controller = new AbortController();
      aborts.set(req.id, controller);
      const out = await core.render({ ...req.req, signal: controller.signal });
      // Cached buffers must stay in the worker: hand over a copy.
      return { width: out.width, height: out.height, data: new Uint8Array(out.data) };
    }
    case 'export':
      return core.export(req.req);
    case 'geometry':
      return core.geometry(req.log, req.target, req.upTo);
    case 'unload':
      core.unload();
      return undefined;
    case 'asset':
      core.putAsset(req.assetId, req.bytes);
      return undefined;
    case 'abort':
      aborts.get(req.target)?.abort();
      return undefined;
  }
}
