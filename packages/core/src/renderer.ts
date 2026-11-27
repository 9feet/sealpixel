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

/**
 * What the session talks to. Implemented by `InlineRenderer` (same thread)
 * and `WorkerRenderer` (message protocol to a worker running `startSealpixelWorker`).
 */
export interface Renderer {
  init(): Promise<{ coreVersion: string; plugins: Record<string, number> }>;
  load(bytes: Uint8Array, id: string, options?: RendererLoadOptions): Promise<LoadedSource>;
  loadWorkingCopy(workingCopy: RgbaBuffer, descriptor: SourceDescriptor): Promise<LoadedSource>;
  loadWorkingCopyEncoded(bytes: Uint8Array, descriptor: SourceDescriptor): Promise<LoadedSource>;
  render(req: RenderRequest): Promise<RgbaBuffer>;
  export(req: ExportRequest): Promise<ExportResult>;
  geometry(req: {
    log: RenderRequest['log'];
    target: 'workingCopy' | 'full';
    upTo?: number;
  }): Promise<Geometry>;
  unload(): Promise<void>;
  /** Stores a verified asset for kernels that reference it by id. */
  putAsset(id: string, bytes: Uint8Array): Promise<void>;
  dispose(): void;
}
