/**
 * The renderer's logic, independent of where it runs. `startSealpixelWorker`
 * wraps it behind a message protocol; `InlineRenderer` calls it directly.
 * It owns the decoded source, the working copy, and a per-stage preview cache.
 */
import type { RgbaBuffer, SealpixelWasm } from '@sealpixel/wasm';
import { canonicalJson } from './canonical-json.js';
import { compile, type PipelineStage, toCoreStages, toPipeline } from './compile.js';
import { SealpixelError } from './errors.js';
import { runExternalKernel } from './external-kernel.js';
import { type Geometry, PLAN_VERSION, type RenderPlan } from './plan.js';
import type { AnyPlugin, KernelContext, PlanContext } from './plugin.js';
import { createRegistry, type Registry } from './registry.js';
import { toCoreOutput } from './render.js';
import type { EditLog, OutputOptions, SourceDescriptor } from './types.js';

export interface LoadedSource {
  descriptor: SourceDescriptor;
  /** Full-resolution pixels are kept only when under the megapixel limit. */
  resident: boolean;
  workingCopy: RgbaBuffer;
}

export interface RenderRequest {
  log: EditLog;
  /** `workingCopy` renders on the working copy in preview mode; `full` renders the resident source in truth mode. */
  target: 'workingCopy' | 'full';
  upTo?: number;
  signal?: AbortSignal;
}

export interface ExportRequest {
  log: EditLog;
  output: OutputOptions;
  upTo?: number;
  embedEditLog?: boolean;
}

export interface ExportResult {
  /** Backed by a plain `ArrayBuffer`, so it is a `BlobPart`. */
  bytes: Uint8Array<ArrayBuffer>;
  mimeType: OutputOptions['format'];
  width: number;
  height: number;
  hash: string;
}

export interface RendererCoreOptions {
  plugins: readonly AnyPlugin[];
  /** Full-resolution pixels above this are not kept after loading. `RendererLoadOptions` overrides it per load. */
  maxClientMegapixels: number;
  /** Longest side of the preview working copy. */
  workingCopyMaxSide: number;
  /** Cached stage outputs kept for the preview pipeline. */
  cacheEntries?: number;
}

/** Per-load overrides of `RendererCoreOptions`. The session passes its `limits` here. */
export interface RendererLoadOptions {
  /** Full-resolution pixels above this are not kept after loading. Defaults to the renderer's option. */
  maxClientMegapixels?: number;
}

export class RendererCore {
  readonly registry: Registry;
  private readonly options: RendererCoreOptions;
  private full: RgbaBuffer | null = null;
  /** The source's ICC profile, kept with the resident pixels for the export. */
  private icc: Uint8Array | undefined;
  private workingCopy: RgbaBuffer | null = null;
  private descriptor: SourceDescriptor | null = null;
  private readonly cache = new Map<string, RgbaBuffer>();
  /**
   * Increments whenever the source changes. It is part of every cache key: a
   * render that awaits an external kernel can outlive a load, and its output
   * must not reach the cache of the new source.
   */
  private sourceGeneration = 0;

  constructor(
    readonly wasm: SealpixelWasm,
    options: RendererCoreOptions,
  ) {
    this.options = options;
    this.registry = createRegistry(options.plugins);
  }

  putAsset(id: string, bytes: Uint8Array): void {
    this.wasm.assetPut(id, bytes);
  }

  hasAsset(id: string): boolean {
    return this.wasm.assetHas(id);
  }

  info(): { coreVersion: string; plugins: Record<string, number> } {
    return { coreVersion: this.wasm.version(), plugins: this.registry.pluginVersions() };
  }

  /** Decodes `bytes`, derives the descriptor and working copy, and drops the full image when too large. */
  load(bytes: Uint8Array, id: string, loadOptions: RendererLoadOptions = {}): LoadedSource {
    const decoded = this.wasm.decode(bytes);
    const hash = this.wasm.sha256Hex(bytes);
    const descriptor: SourceDescriptor = {
      id,
      width: decoded.width,
      height: decoded.height,
      hash,
      mimeType: decoded.mimeType,
    };
    const megapixels = (decoded.width * decoded.height) / 1e6;
    const maxClientMegapixels = loadOptions.maxClientMegapixels ?? this.options.maxClientMegapixels;
    const resident = megapixels <= maxClientMegapixels;
    const workingCopy = this.wasm.resizeWorkingCopy(decoded, this.options.workingCopyMaxSide);
    this.full = resident ? decoded : null;
    this.icc = resident ? decoded.icc : undefined;
    this.workingCopy = workingCopy;
    this.descriptor = descriptor;
    this.cache.clear();
    this.sourceGeneration++;
    return {
      descriptor,
      resident,
      workingCopy: { ...workingCopy, data: new Uint8Array(workingCopy.data) },
    };
  }

  /** Decodes an encoded working copy (for example one the host built elsewhere) and uses it as the preview source. */
  loadWorkingCopyEncoded(bytes: Uint8Array, descriptor: SourceDescriptor): LoadedSource {
    return this.loadWorkingCopy(this.wasm.decode(bytes), descriptor);
  }

  /** Accepts pixels decoded elsewhere, for example by a native decoder. Never resident. */
  loadWorkingCopy(workingCopy: RgbaBuffer, descriptor: SourceDescriptor): LoadedSource {
    this.full = null;
    this.icc = undefined;
    this.workingCopy = workingCopy;
    this.descriptor = descriptor;
    this.cache.clear();
    this.sourceGeneration++;
    return {
      descriptor,
      resident: false,
      workingCopy: { ...workingCopy, data: new Uint8Array(workingCopy.data) },
    };
  }

  hasSource(): boolean {
    return this.descriptor !== null;
  }

  isResident(): boolean {
    return this.full !== null;
  }

  unload(): void {
    this.full = null;
    this.icc = undefined;
    this.workingCopy = null;
    this.descriptor = null;
    this.cache.clear();
    this.sourceGeneration++;
  }

  /** Renders the log. Preview renders are split per stage and cached by prefix. */
  async render(req: RenderRequest): Promise<RgbaBuffer> {
    const { descriptor } = this.require();
    const image = req.target === 'full' ? this.full : this.workingCopy;
    if (!image) {
      throw new SealpixelError(
        'SOURCE_MISMATCH',
        req.target === 'full'
          ? 'full-resolution pixels are not resident; render the original outside the browser'
          : 'no source loaded',
      );
    }
    const mode = req.target === 'full' ? 'truth' : 'preview';
    const doc = compile(req.log, this.registry, req.upTo);
    const logical = { width: descriptor.width, height: descriptor.height };
    const ctx: PlanContext = {
      logical,
      actual: { width: image.width, height: image.height },
      scale: image.width / logical.width,
      mode,
    };
    const stages = toPipeline(doc, this.registry, ctx);
    return this.runStages(stages, image, logical, mode, req.signal, mode === 'preview');
  }

  async export(req: ExportRequest): Promise<ExportResult> {
    const rendered = await this.render({
      log: req.log,
      target: 'full',
      ...(req.upTo === undefined ? {} : { upTo: req.upTo }),
    });
    const coreOutput = toCoreOutput(req.output);
    if (req.embedEditLog) {
      coreOutput['embed'] = canonicalJson({ log: req.log, index: req.upTo ?? req.log.ops.length });
    }
    const bytes = this.wasm.encode(rendered, JSON.stringify(coreOutput), this.icc);
    return {
      bytes,
      mimeType: req.output.format,
      width: rendered.width,
      height: rendered.height,
      hash: this.wasm.sha256Hex(bytes),
    };
  }

  geometry(log: EditLog, target: 'workingCopy' | 'full', upTo?: number): Geometry {
    const { descriptor } = this.require();
    const image = (target === 'full' ? this.full : this.workingCopy) ?? this.workingCopy;
    if (!image) throw new SealpixelError('SOURCE_MISMATCH', 'no source loaded');
    const logical = { width: descriptor.width, height: descriptor.height };
    const doc = compile(log, this.registry, upTo);
    const stages = toPipeline(doc, this.registry, {
      logical,
      actual: { width: image.width, height: image.height },
      scale: image.width / logical.width,
      mode: target === 'full' ? 'truth' : 'preview',
    });
    const core = stages.filter((s) => s.kind === 'core');
    const plan: RenderPlan = {
      version: PLAN_VERSION,
      source: logical,
      bufferScale: image.width / logical.width,
      stages: toCoreStages(core),
    };
    return JSON.parse(
      this.wasm.resolveGeometry(JSON.stringify(plan), image.width, image.height),
    ) as Geometry;
  }

  private require(): { descriptor: SourceDescriptor } {
    if (!this.descriptor) throw new SealpixelError('SOURCE_MISMATCH', 'no source loaded');
    return { descriptor: this.descriptor };
  }

  private async runStages(
    stages: PipelineStage[],
    image: RgbaBuffer,
    logical: { width: number; height: number },
    mode: 'truth' | 'preview',
    signal: AbortSignal | undefined,
    useCache: boolean,
  ): Promise<RgbaBuffer> {
    let current = image;
    let currentLogical = logical;
    const generation = this.sourceGeneration;
    let prefix = `${generation}:${image.width}x${image.height}`;
    for (const stage of stages) {
      if (signal?.aborted) throw new SealpixelError('ABORTED', 'render aborted');
      prefix += `|${canonicalJson({ n: stage.name, p: stage.params })}`;
      const cached = useCache ? this.cache.get(prefix) : undefined;
      if (cached) {
        current = cached;
        currentLogical = this.logicalAfter(stage, currentLogical, current, image, logical);
        continue;
      }
      if (stage.kind === 'core') {
        const plan: RenderPlan = {
          version: PLAN_VERSION,
          source: currentLogical,
          bufferScale: current.width / currentLogical.width,
          stages: toCoreStages([stage]),
        };
        const planJson = JSON.stringify(plan);
        const geometry = JSON.parse(
          this.wasm.resolveGeometry(planJson, current.width, current.height),
        ) as Geometry;
        current = this.wasm.renderRgba(current, planJson);
        currentLogical = geometry.logicalOut;
      } else {
        const kctx: KernelContext = {
          logical: currentLogical,
          actual: { width: current.width, height: current.height },
          scale: current.width / currentLogical.width,
          mode,
          asset: (id) => {
            throw new SealpixelError(
              'MISSING_ASSET',
              `asset "${id}" is not available to JS kernels yet`,
              { assetId: id },
            );
          },
          signal: signal ?? new AbortController().signal,
        };
        const out = await runExternalKernel(stage.plugin, current, stage.params, kctx);
        if (out.width !== current.width || out.height !== current.height) {
          currentLogical = {
            width: Math.round(currentLogical.width * (out.width / current.width)),
            height: Math.round(currentLogical.height * (out.height / current.height)),
          };
        }
        current = out;
      }
      // A stale entry would only push a live one out of the cache.
      if (useCache && generation === this.sourceGeneration) this.remember(prefix, current);
    }
    return current;
  }

  /** Recomputes the logical size after a cached stage by asking the core for its geometry. */
  private logicalAfter(
    stage: PipelineStage,
    logicalIn: { width: number; height: number },
    out: RgbaBuffer,
    _image: RgbaBuffer,
    _sourceLogical: { width: number; height: number },
  ): { width: number; height: number } {
    if (stage.kind !== 'core') {
      return {
        width: Math.round(logicalIn.width * (out.width / out.width)),
        height: logicalIn.height,
      };
    }
    // The cached buffer already has the output size; the logical size is the
    // geometry of this single stage on a buffer with the input's logical size.
    const plan: RenderPlan = {
      version: PLAN_VERSION,
      source: logicalIn,
      bufferScale: 1,
      stages: toCoreStages([stage]),
    };
    const g = JSON.parse(
      this.wasm.resolveGeometry(JSON.stringify(plan), logicalIn.width, logicalIn.height),
    ) as Geometry;
    return g.logicalOut;
  }

  private remember(key: string, value: RgbaBuffer): void {
    const limit = this.options.cacheEntries ?? 6;
    if (this.cache.has(key)) this.cache.delete(key);
    this.cache.set(key, value);
    while (this.cache.size > limit) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
  }

  /** For tests: number of cached stage outputs. */
  cacheSize(): number {
    return this.cache.size;
  }
}
