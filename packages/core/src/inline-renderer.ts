import { loadSealpixelWasm, type RgbaBuffer, type SealpixelWasm } from '@sealpixel/wasm';
import type { Renderer } from './renderer.js';
import {
  RendererCore,
  type RendererCoreOptions,
  type RendererLoadOptions,
} from './renderer-core.js';
import type { SourceDescriptor } from './types.js';

/** Runs the renderer on the calling thread. Fallback where Workers are unavailable, and the server's renderer. */
export class InlineRenderer implements Renderer {
  private core: RendererCore | null = null;
  private readonly ready: Promise<RendererCore>;

  constructor(options: RendererCoreOptions & { wasm?: SealpixelWasm }) {
    this.ready = (options.wasm ? Promise.resolve(options.wasm) : loadSealpixelWasm()).then(
      (wasm) => {
        this.core = new RendererCore(wasm, options);
        return this.core;
      },
    );
  }

  async init() {
    return (await this.ready).info();
  }
  async load(bytes: Uint8Array, id: string, options?: RendererLoadOptions) {
    return (await this.ready).load(bytes, id, options);
  }
  async loadWorkingCopy(workingCopy: RgbaBuffer, descriptor: SourceDescriptor) {
    return (await this.ready).loadWorkingCopy(workingCopy, descriptor);
  }
  async loadWorkingCopyEncoded(bytes: Uint8Array, descriptor: SourceDescriptor) {
    return (await this.ready).loadWorkingCopyEncoded(bytes, descriptor);
  }
  async render(req: Parameters<Renderer['render']>[0]) {
    return (await this.ready).render(req);
  }
  async export(req: Parameters<Renderer['export']>[0]) {
    return (await this.ready).export(req);
  }
  async geometry(req: Parameters<Renderer['geometry']>[0]) {
    return (await this.ready).geometry(req.log, req.target, req.upTo);
  }
  async unload() {
    (await this.ready).unload();
  }
  async putAsset(id: string, bytes: Uint8Array) {
    (await this.ready).putAsset(id, bytes);
  }
  dispose() {
    this.core?.unload();
  }
  /** For tests. */
  async coreForTest(): Promise<RendererCore> {
    return this.ready;
  }
}
