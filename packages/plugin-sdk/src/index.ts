import type {
  AssetDeclaration,
  Document,
  DocumentRegistry,
  KernelDef,
  Operation,
  OperationBase,
  OperationDef,
  OperationSchema,
  PlanContext,
  SealpixelPlugin,
  SourceDescriptor,
  StageParams,
  ToolDef,
  ValidateContext,
  ValidateDocumentContext,
} from '@sealpixel/core';
import { describeIssues, mergeOptions, type OptionsDef } from './options.js';

export type {
  AssetDeclaration,
  Document,
  DocumentRegistry,
  KernelContext,
  KernelDef,
  OperationDef,
  OperationSchema,
  OptionsSchema,
  PlanContext,
  PreviewHint,
  SealpixelPlugin,
  StageParams,
  ToolContext,
  ToolDef,
  ValidateContext,
  ValidateDocumentContext,
} from '@sealpixel/core';
export {
  type Area,
  type AreaKind,
  type AreaPoint,
  AreaRotationSchema,
  AreaSchema,
  areaToPlan,
  MAX_AREA_POINTS,
  MAX_AREA_ROTATION,
} from './area.js';
export { describeIssues, mergeOptions, type OptionsDef } from './options.js';
export {
  type AssetOption,
  AssetOptionSchema,
  ColorChannelSchema,
  ColorSchema,
  colorFromHex,
  HexColorSchema,
  inPalette,
  type NumberRange,
  operationBaseShape,
  requireInRange,
  sameColor,
  withinRange,
} from './schema.js';

/**
 * Declares one operation: its wire type, a runtime schema and a pure reducer
 * over the plugin's document slice.
 */
export function defineOperation<Doc, Op extends OperationBase<string>>(def: {
  type: Op['type'];
  schema: OperationSchema<Op>;
  reduce: (slice: Doc, op: Op) => Doc;
  migrate?: (fromVersion: number, op: unknown) => unknown;
}): OperationDef<Doc, Op> {
  if (!def.type.includes('.')) {
    throw new TypeError(`operation type "${def.type}" must be namespaced as "<plugin>.<verb>"`);
  }
  return def;
}

export interface PluginInput<Id extends string, Doc, Options = undefined> {
  id: Id;
  version: number;
  // biome-ignore lint/suspicious/noExplicitAny: heterogeneous op types are erased at the registry boundary
  operations: ReadonlyArray<OperationDef<Doc, any>>;
  initialDocument: Doc;
  stage: { name: string; order: number };
  toPlan: (slice: Doc, ctx: PlanContext & { options: Options }) => StageParams | null;
  kernel: KernelDef;
  tool?: () => Promise<ToolDef>;
  /** Declared assets, or a function of the options (a sticker library, fonts). */
  assets?: AssetDeclaration[] | ((options: Options) => AssetDeclaration[]);
  /** Options schema and defaults. Omit for plugins without options. */
  options?: OptionsDef<Options>;
  /** Constraint check per operation; return a message to reject. */
  validate?: (op: Operation, ctx: ValidateContext<Doc, Options>) => string | null;
  /** Constraint check on the final state before export or server render. */
  validateDocument?: (slice: Doc, ctx: ValidateDocumentContext<Options>) => string | null;
  /** Ops that seed an empty log from option defaults (a default preset, a locked watermark). */
  initialOps?: (ctx: { options: Options; source: SourceDescriptor }) => Omit<Operation, 'id'>[];
}

/** A plugin whose `options` and `configure` are typed. */
export type ConfigurablePlugin<Id extends string, Doc, Options> = Omit<
  SealpixelPlugin<Id, Doc, Options>,
  'options' | 'configure'
> & {
  options: Options;
  configure: (partial: Partial<Options>) => ConfigurablePlugin<Id, Doc, Options>;
};

/** Validates the static shape of a plugin and returns it typed for the registry. */
export function definePlugin<Id extends string, Doc, Options extends object>(
  input: PluginInput<Id, Doc, Options> & { options: OptionsDef<Options> },
): ConfigurablePlugin<Id, Doc, Options>;
export function definePlugin<Id extends string, Doc>(
  input: PluginInput<Id, Doc, undefined>,
): SealpixelPlugin<Id, Doc>;
// biome-ignore lint/suspicious/noExplicitAny: the overloads above carry the public types
export function definePlugin<Id extends string, Doc>(input: PluginInput<Id, Doc, any>): any {
  if (!/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/.test(input.id)) {
    throw new TypeError(`plugin id "${input.id}" must be lowercase dot-separated segments`);
  }
  if (!Number.isInteger(input.version) || input.version < 1) {
    throw new TypeError(`plugin "${input.id}" version must be a positive integer`);
  }
  const seen = new Set<string>();
  for (const op of input.operations) {
    if (!op.type.startsWith(`${input.id}.`)) {
      throw new TypeError(`operation "${op.type}" must start with "${input.id}."`);
    }
    if (seen.has(op.type)) throw new TypeError(`duplicate operation type "${op.type}"`);
    seen.add(op.type);
  }
  if (!Number.isFinite(input.stage.order)) {
    throw new TypeError(`plugin "${input.id}" stage order must be a finite number`);
  }
  const { options: optionsDef, assets, ...rest } = input;
  if (!optionsDef) {
    if (typeof assets === 'function') {
      throw new TypeError(`plugin "${input.id}" declares assets as a function but has no options`);
    }
    return assets ? { ...rest, assets } : rest;
  }
  // biome-ignore lint/suspicious/noExplicitAny: options are validated by the schema at runtime
  const build = (options: any): SealpixelPlugin<Id, Doc, unknown> => ({
    ...rest,
    assets: typeof assets === 'function' ? assets(options) : (assets ?? []),
    options,
    optionsSchema: optionsDef.schema,
    optionsDescribe: (optionsDef.describe ?? {}) as Readonly<Record<string, string>>,
    optionsDefaults: optionsDef.defaults,
    toPlan: (slice, ctx) => input.toPlan(slice, { ...ctx, options }),
    configure: (partial) => {
      const merged = mergeOptions(options as object, partial);
      const parsed = optionsDef.schema.safeParse
        ? optionsDef.schema.safeParse(merged)
        : { success: true as const, data: optionsDef.schema.parse(merged) };
      if (!parsed.success) {
        throw new TypeError(`plugin "${input.id}" options: ${describeIssues(parsed.error)}`);
      }
      return build(parsed.data);
    },
  });
  // Defaults must satisfy the schema themselves: a plugin author's typo fails at definition time.
  return build(optionsDef.schema.parse(optionsDef.defaults));
}

/** Reads a plugin's slice from a document with the right type. */
export function sliceOf<K extends keyof DocumentRegistry>(
  doc: Document,
  id: K,
): DocumentRegistry[K] {
  return doc[id];
}
