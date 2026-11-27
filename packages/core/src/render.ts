import {
  type DecodedImage,
  loadSealpixelWasm,
  type RgbaBuffer,
  type SealpixelWasm,
} from '@sealpixel/wasm';
import { withAssets } from './assets.js';
import { canonicalJson } from './canonical-json.js';
import { compile, type PipelineStage, toCoreStages, toPipeline } from './compile.js';
import { SealpixelError } from './errors.js';
import { runExternalKernel } from './external-kernel.js';
import { editLogHash, MANIFEST_VERSION, type RenderManifest, renderHash } from './manifest.js';
import { type Geometry, PLAN_VERSION, type RenderPlan, type Stage } from './plan.js';
import type { KernelContext, PlanContext } from './plugin.js';
import { createRegistry, type Registry } from './registry.js';
import type {
  EditLog,
  OutputFormat,
  OutputOptions,
  RenderOptions,
  RenderResult,
  RenderSource,
} from './types.js';

const FORMAT_TO_CORE: Record<OutputFormat, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpeg',
  'image/webp': 'webp',
};

const EMPTY_REGISTRY = createRegistry([]);

/**
 * Renders `log` against `source` and encodes the result.
 *
 * Pure with respect to its inputs: same bytes, same log, same options, same
 * plugins and the same core version produce the same output bytes on every
 * runtime. Core stages run inside the wasm; JS kernels run between them
 * through the same orchestrator on every runtime.
 */
export async function render(
  source: RenderSource,
  log: EditLog,
  options: RenderOptions,
): Promise<RenderResult> {
  const wasm = options.wasm ?? (await loadSealpixelWasm());
  const registry = options.registry ?? EMPTY_REGISTRY;
  throwIfAborted(options.signal);

  const mode = options.mode ?? 'truth';
  // What a manifest needs is checked before the hash and the decode, the
  // expensive steps. A buffer source names its hash explicitly: the log's
  // `source.hash` is a claim about bytes this call never saw.
  if (options.manifest && mode !== 'truth') {
    throw new SealpixelError(
      'INVALID_REQUEST',
      'a manifest describes a truth render; a preview cannot be verified',
    );
  }
  const sourceHash = !options.manifest
    ? undefined
    : source instanceof Uint8Array
      ? wasm.sha256Hex(source)
      : options.sourceHash;
  if (options.manifest && sourceHash === undefined) {
    throw new SealpixelError(
      'INVALID_REQUEST',
      'a manifest needs the hash of the original: pass the bytes as source, or sourceHash with a buffer',
    );
  }

  const t0 = now();
  const image = source instanceof Uint8Array ? tryCore(() => wasm.decode(source)) : source;
  const decodeMs = now() - t0;

  if (
    mode === 'truth' &&
    (image.width !== log.source.width || image.height !== log.source.height)
  ) {
    throw new SealpixelError(
      'SOURCE_MISMATCH',
      `truth render expects ${log.source.width}x${log.source.height}, got ${image.width}x${image.height}`,
    );
  }
  if (log.ops.length > 0 && registry === EMPTY_REGISTRY) {
    throw new SealpixelError('INVALID_EDIT_LOG', 'log has ops but no registry was given');
  }
  throwIfAborted(options.signal);

  const t1 = now();
  const { stages, logical } = compileStages(registry, image, log, mode, options.upTo);
  const rendered = await withAssets(
    () =>
      executeStages(wasm, stages, image, logical, {
        mode,
        ...(options.manifest ? { pixelHash: true } : {}),
        ...(options.signal === undefined ? {} : { signal: options.signal }),
      }),
    options.assets,
    (id, bytes) => wasm.assetPut(id, bytes),
  );
  const renderMs = now() - t1;
  throwIfAborted(options.signal);

  const t2 = now();
  const coreOutput = toCoreOutput(options.output);
  if (options.embedEditLog) {
    coreOutput['embed'] = canonicalJson({ log, index: options.upTo ?? log.ops.length });
  }
  // A decoded source carries its ICC profile; pixels given by the caller carry
  // what the caller attached, if anything. No `instanceof`: a typed array from
  // another realm is still a profile.
  const icc = (image as Partial<DecodedImage>).icc;
  const bytes = tryCore(() => wasm.encode(rendered, JSON.stringify(coreOutput), icc));
  const encodeMs = now() - t2;

  const result: RenderResult = {
    bytes,
    mimeType: options.output.format,
    width: rendered.width,
    height: rendered.height,
    hash: wasm.sha256Hex(bytes),
    coreVersion: wasm.version(),
    timings: { decode: decodeMs, render: renderMs, encode: encodeMs },
  };
  if (options.manifest && sourceHash !== undefined) {
    const t3 = now();
    result.manifest = buildManifest(wasm, registry, stages, logical, log, options, {
      sourceHash,
      rendered,
      bytes: result.hash,
      output: toCoreOutput(options.output),
      mimeType: (image as Partial<DecodedImage>).mimeType,
    });
    result.timings['manifest'] = now() - t3;
  }
  return result;
}

/**
 * The manifest of a finished render, from the stages that rendered. The plan
 * is the single core plan of a render whose stages all ran in the core; a
 * pipeline with a plugin kernel outside the core lists the kernels instead,
 * and only a JavaScript runtime can verify it. `output.options` never
 * carries `embed`: the log is in `editLog`, and `embedEditLog` says whether
 * the file holds it too.
 */
function buildManifest(
  wasm: SealpixelWasm,
  registry: Registry,
  stages: readonly PipelineStage[],
  logical: { width: number; height: number },
  log: EditLog,
  options: RenderOptions,
  result: {
    sourceHash: string;
    rendered: RgbaBuffer & { pixelHash?: string };
    bytes: string;
    output: Record<string, unknown>;
    mimeType: string | undefined;
  },
): RenderManifest {
  const index = options.upTo ?? log.ops.length;
  const kernels = stages.filter((s) => s.kind !== 'core').map((s) => s.name);
  const plan: RenderPlan | undefined =
    kernels.length === 0
      ? { version: PLAN_VERSION, source: logical, bufferScale: 1, stages: toCoreStages(stages) }
      : undefined;
  const plugins = registry.pluginVersions();
  const renderer = wasm.identity();
  // From the core when the last stage ran there; a kernel outside the core
  // leaves its buffer in JavaScript, which is then hashed from there.
  const pixelHash = result.rendered.pixelHash ?? wasm.pixelHash(result.rendered);
  const logHash = editLogHash(wasm.sha256Hex, log, index);
  return {
    version: MANIFEST_VERSION,
    source: {
      width: log.source.width,
      height: log.source.height,
      hash: result.sourceHash,
      ...(result.mimeType === undefined ? {} : { mimeType: result.mimeType }),
    },
    editLog: { log, index },
    editLogHash: logHash,
    ...(plan ? { plan } : { kernels }),
    plugins,
    renderer,
    output: {
      options: result.output,
      ...(options.embedEditLog ? { embedEditLog: true } : {}),
      width: result.rendered.width,
      height: result.rendered.height,
      pixelHash,
      byteHash: result.bytes,
    },
    renderHash: renderHash(wasm.sha256Hex, {
      sourceHash: result.sourceHash,
      editsHash: logHash,
      plugins,
      renderer,
      pixelHash,
      byteHash: result.bytes,
    }),
  };
}

export interface PipelineOptions {
  mode: 'truth' | 'preview';
  upTo?: number;
  signal?: AbortSignal;
}

/**
 * Compiles the log and executes it: consecutive core stages become one wasm
 * call, every external kernel runs in between on the RGBA buffer.
 */
export async function runPipeline(
  wasm: SealpixelWasm,
  registry: Registry,
  image: RgbaBuffer,
  log: EditLog,
  options: PipelineOptions,
): Promise<RgbaBuffer> {
  const { stages, logical } = compileStages(registry, image, log, options.mode, options.upTo);
  return executeStages(wasm, stages, image, logical, options);
}

/**
 * The core plan of a truth render of `ops[0..upTo)`, when every stage runs in
 * the core, and otherwise the stages that run outside it. What a render
 * manifest records, and what a C2PA manifest definition is made from.
 */
export function compileCorePlan(
  log: EditLog,
  registry: Registry,
  upTo?: number,
): {
  /** The one core plan, when every stage runs in the core. */
  plan?: RenderPlan;
  /** The core stages in order, whatever runs between them. */
  coreStages: Stage[];
  kernels: { name: string; order: number }[];
} {
  const logical = { width: log.source.width, height: log.source.height };
  const { stages } = compileStages(registry, { ...logical, data: EMPTY }, log, 'truth', upTo);
  const kernels = stages
    .filter((s) => s.kind !== 'core')
    .map((s) => ({ name: s.name, order: s.order }));
  const coreStages = toCoreStages(stages.filter((s) => s.kind === 'core'));
  return kernels.length === 0
    ? {
        plan: { version: PLAN_VERSION, source: logical, bufferScale: 1, stages: coreStages },
        coreStages,
        kernels,
      }
    : { coreStages, kernels };
}

const EMPTY = new Uint8Array(0);

/** Compiles `ops[0..upTo)` into the ordered stages for a buffer of `image`'s size. */
function compileStages(
  registry: Registry,
  image: RgbaBuffer,
  log: EditLog,
  mode: 'truth' | 'preview',
  upTo: number | undefined,
): { stages: PipelineStage[]; logical: { width: number; height: number } } {
  const doc = compile(log, registry, upTo);
  const logical = { width: log.source.width, height: log.source.height };
  const ctx: PlanContext = {
    logical,
    actual: { width: image.width, height: image.height },
    scale: image.width / log.source.width,
    mode,
  };
  return { stages: toPipeline(doc, registry, ctx), logical };
}

/** Runs the stages: consecutive core stages as one wasm call, every external kernel in between. */
async function executeStages(
  wasm: SealpixelWasm,
  stages: readonly PipelineStage[],
  image: RgbaBuffer,
  logical: { width: number; height: number },
  options: Pick<PipelineOptions, 'mode' | 'signal'> & { pixelHash?: boolean },
): Promise<RgbaBuffer & { pixelHash?: string }> {
  let current: RgbaBuffer & { pixelHash?: string } = image;
  let currentLogical = logical;
  const all = [...segments(stages)];
  for (const [i, segment] of all.entries()) {
    throwIfAborted(options.signal);
    if (segment.kind === 'core') {
      const plan: RenderPlan = {
        version: PLAN_VERSION,
        source: currentLogical,
        bufferScale: current.width / currentLogical.width,
        stages: toCoreStages(segment.stages),
      };
      const planJson = JSON.stringify(plan);
      const geometry = JSON.parse(
        tryCore(() => wasm.resolveGeometry(planJson, current.width, current.height)),
      ) as Geometry;
      const last = i === all.length - 1;
      current = tryCore(() =>
        wasm.renderRgba(current, planJson, options.pixelHash && last ? { pixelHash: true } : {}),
      );
      currentLogical = geometry.logicalOut;
    } else {
      const stage = segment.stage;
      const kctx: KernelContext = {
        logical: currentLogical,
        actual: { width: current.width, height: current.height },
        scale: current.width / currentLogical.width,
        mode: options.mode,
        asset: (id) => {
          throw new SealpixelError(
            'INVALID_EDIT_LOG',
            `asset "${id}" requested but assets are not supported yet`,
          );
        },
        signal: options.signal ?? new AbortController().signal,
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
  }
  return current;
}

type Segment =
  | { kind: 'core'; stages: PipelineStage[] }
  | { kind: 'external'; stage: Extract<PipelineStage, { kind: 'js' | 'wasm' }> };

function* segments(stages: readonly PipelineStage[]): Generator<Segment> {
  let run: PipelineStage[] = [];
  for (const stage of stages) {
    if (stage.kind === 'core') {
      run.push(stage);
      continue;
    }
    if (run.length > 0) {
      yield { kind: 'core', stages: run };
      run = [];
    }
    yield { kind: 'external', stage };
  }
  if (run.length > 0) yield { kind: 'core', stages: run };
}

/** Maps the public output options onto the Rust `OutputOptions` JSON. */
export function toCoreOutput(output: OutputOptions): Record<string, unknown> {
  const core: Record<string, unknown> = { format: FORMAT_TO_CORE[output.format] };
  if (output.quality !== undefined) core['quality'] = output.quality;
  if (output.progressive !== undefined) core['progressive'] = output.progressive;
  if (output.chromaSubsampling !== undefined) core['chromaSubsampling'] = output.chromaSubsampling;
  if (output.lossless !== undefined) core['lossless'] = output.lossless;
  if (output.background !== undefined) core['background'] = output.background;
  return core;
}

/**
 * The inverse of `toCoreOutput`, for the options a render manifest records.
 * `embed` is not an option here: `embedEditLog` regenerates it from the log.
 */
export function fromCoreOutput(core: Record<string, unknown>): OutputOptions {
  const format = (Object.keys(FORMAT_TO_CORE) as OutputFormat[]).find(
    (f) => FORMAT_TO_CORE[f] === core['format'],
  );
  if (format === undefined) {
    throw new SealpixelError('INVALID_REQUEST', `unknown output format ${String(core['format'])}`);
  }
  const output: OutputOptions = { format };
  if (typeof core['quality'] === 'number') output.quality = core['quality'];
  if (typeof core['progressive'] === 'boolean') output.progressive = core['progressive'];
  if (core['chromaSubsampling'] === '4:2:0' || core['chromaSubsampling'] === '4:4:4')
    output.chromaSubsampling = core['chromaSubsampling'];
  if (typeof core['lossless'] === 'boolean') output.lossless = core['lossless'];
  if (Array.isArray(core['background']) && core['background'].length === 3)
    output.background = core['background'] as [number, number, number];
  return output;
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
