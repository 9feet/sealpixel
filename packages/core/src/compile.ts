import { SealpixelError } from './errors.js';
import type { Stage } from './plan.js';
import type { AnyPlugin, Document, PlanContext, StageParams } from './plugin.js';
import type { Registry } from './registry.js';
import type { EditLog } from './types.js';

/**
 * Folds `ops[0..upTo)` into the derived document. Pure. Ops with unknown
 * types (only present when parsed with `tolerateUnknown`) are skipped.
 */
export function compile(log: EditLog, registry: Registry, upTo: number = log.ops.length): Document {
  const doc = registry.initialDocument() as Record<string, unknown>;
  const end = Math.max(0, Math.min(upTo, log.ops.length));
  for (let i = 0; i < end; i++) {
    const op = log.ops[i] as unknown as { type: string };
    const entry = registry.byOpType.get(op.type);
    if (!entry) continue;
    doc[entry.plugin.id] = entry.def.reduce(doc[entry.plugin.id], op);
  }
  return doc as Document;
}

/** A stage in the full pipeline, before it is split into core and external segments. */
export type PipelineStage =
  | { kind: 'core'; name: Stage['kind']; order: number; params: StageParams }
  | { kind: 'js' | 'wasm'; name: string; order: number; plugin: AnyPlugin; params: StageParams };

/**
 * Asks every plugin for its stage parameters and produces the ordered stage
 * list. Core stages with the same name are shallow-merged in plugin order.
 */
export function toPipeline(doc: Document, registry: Registry, ctx: PlanContext): PipelineStage[] {
  const stages: PipelineStage[] = [];
  const coreByName = new Map<string, Extract<PipelineStage, { kind: 'core' }>>();
  for (const plugin of registry.plugins) {
    const params = plugin.toPlan((doc as Record<string, unknown>)[plugin.id], {
      ...ctx,
      options: plugin.options,
    });
    if (params === null) continue;
    if (plugin.kernel.kind === 'core') {
      const name = plugin.stage.name as Stage['kind'];
      const existing = coreByName.get(name);
      if (existing) {
        existing.params = { ...existing.params, ...params };
        continue;
      }
      const stage = { kind: 'core' as const, name, order: plugin.stage.order, params };
      coreByName.set(name, stage);
      stages.push(stage);
    } else {
      stages.push({
        kind: plugin.kernel.kind,
        name: plugin.stage.name,
        order: plugin.stage.order,
        plugin,
        params,
      });
    }
  }
  return stages.sort((a, b) => a.order - b.order);
}

/** Converts a run of core pipeline stages into Rust `Stage` values. */
export function toCoreStages(stages: readonly PipelineStage[]): Stage[] {
  return stages.map((s) => {
    if (s.kind !== 'core') {
      throw new SealpixelError('INVALID_EDIT_LOG', `stage "${s.name}" is not a core stage`);
    }
    return { kind: s.name, ...s.params } as Stage;
  });
}
