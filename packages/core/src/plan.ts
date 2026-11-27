import type { RenderPlan, Stage } from './generated/plan.js';
import type { EditLog } from './types.js';

export type { Geometry, Size, StageGeometry } from './generated/geometry.js';
export type {
  ChromaSubsampling,
  Format as CoreFormat,
  OutputOptions as CoreOutputOptions,
} from './generated/output.js';
export type {
  ColorStage,
  CropStage,
  Fit,
  Rect as PlanRect,
  RenderPlan,
  ResizeStage,
  SourceInfo,
  Stage,
} from './generated/plan.js';

/** Mirrors `sealpixel_core::plan::PLAN_VERSION`. */
export const PLAN_VERSION = 1;

/**
 * Builds the plan for `log` executed on a buffer of `actual` size. Until the
 * plugin registry lands, every log compiles to the identity plan.
 */
export function toRenderPlan(
  log: EditLog,
  actual: { width: number; height: number },
  stages: Stage[] = [],
): RenderPlan {
  return {
    version: PLAN_VERSION,
    source: { width: log.source.width, height: log.source.height },
    bufferScale: actual.width / log.source.width,
    stages,
  };
}
