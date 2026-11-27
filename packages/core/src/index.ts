export {
  type AssetResolver,
  type AssetResolverOptions,
  createAssetResolver,
  missingAssetId,
  staticAssetResolver,
  wasmSha256,
  webCryptoSha256,
  withAssets,
} from './assets.js';
export { canonicalJson } from './canonical-json.js';
export { compile, type PipelineStage, toCoreStages, toPipeline } from './compile.js';
export { PNG_KEYWORD, readEmbeddedEditLog, readEmbeddedState } from './embedded.js';
export { SealpixelError, type SealpixelErrorCode } from './errors.js';
export { resetExternalKernels, runExternalKernel } from './external-kernel.js';
export {
  canRedo,
  canUndo,
  createHistory,
  current,
  dispatch,
  redo,
  timeTravel,
  undo,
} from './history.js';
export { estimateMemoryMB, type ImageSize, readImageSize } from './image-size.js';
export { InlineRenderer } from './inline-renderer.js';
export {
  editLogHash,
  MANIFEST_VERSION,
  parseRenderManifest,
  type RendererIdentity,
  type RenderManifest,
  RenderManifestSchema,
  renderHash,
} from './manifest.js';
export { configurePlugins, type PluginOptionsMap, pluginOptionsOf } from './options.js';
export {
  type ChromaSubsampling,
  type ColorStage,
  type CoreFormat,
  type CoreOutputOptions,
  type CropStage,
  type Fit,
  type Geometry,
  PLAN_VERSION,
  type PlanRect,
  type RenderPlan,
  type ResizeStage,
  type Size,
  type SourceInfo,
  type Stage,
  type StageGeometry,
  toRenderPlan,
} from './plan.js';
export type * from './plugin.js';
export {
  createRegistry,
  type ParseIssue,
  type ParseOptions,
  type ParseResult,
  type RegisteredOperation,
  type Registry,
} from './registry.js';
export {
  compileCorePlan,
  fromCoreOutput,
  type PipelineOptions,
  render,
  runPipeline,
  toCoreOutput,
} from './render.js';
export type { Renderer } from './renderer.js';
export {
  type ExportRequest,
  type ExportResult,
  type LoadedSource,
  RendererCore,
  type RendererCoreOptions,
  type RendererLoadOptions,
  type RenderRequest,
} from './renderer-core.js';
export {
  browserSaveFile,
  createEditorSession,
  type DownloadOptions,
  type EditorSession,
  type ExportOptions,
  type LoadOptions,
  type LoadSource,
  type PreviewState,
  type SessionOptions,
  type SessionState,
} from './session.js';
export type * from './types.js';
export {
  type Transport,
  transferablesOf,
  type WorkerRequest,
  type WorkerResponse,
  webTransport,
} from './worker-protocol.js';
export { WorkerRenderer } from './worker-renderer.js';

import type { EditLog, SourceDescriptor } from './types.js';

/** Creates an empty edit log for `source`, recording the registered plugin versions. */
export function createEditLog(
  source: SourceDescriptor,
  registry?: import('./registry.js').Registry,
): EditLog {
  return { version: 1, source, plugins: registry?.pluginVersions() ?? {}, ops: [] };
}
