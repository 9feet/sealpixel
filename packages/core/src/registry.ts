import { z } from 'zod';
import { SealpixelError, type SealpixelErrorCode } from './errors.js';
import type { AnyPlugin, AssetDeclaration, Document, OperationDef } from './plugin.js';
import type { EditLog, Operation, SourceDescriptor } from './types.js';

export interface ParseOptions {
  /**
   * Keep ops whose type is unknown instead of failing. They are ignored by
   * `compile`. Only for forward-compatible previews; servers must not set it.
   */
  tolerateUnknown?: boolean;
}

export interface ParseIssue {
  /** Index into `ops`, or -1 for a top-level problem. */
  index: number;
  code: 'INVALID_EDIT_LOG' | 'UNKNOWN_PLUGIN' | 'UNKNOWN_OPERATION' | 'OPTION_VIOLATION';
  message: string;
}

export type ParseResult = { ok: true; log: EditLog } | { ok: false; issues: ParseIssue[] };

export interface RegisteredOperation {
  plugin: AnyPlugin;
  // biome-ignore lint/suspicious/noExplicitAny: erased at the registry boundary
  def: OperationDef<any, any>;
}

/** Plugins plus everything derived from them: schemas, reducers, stage order. */
export interface Registry {
  /** Sorted by stage order, then id. */
  readonly plugins: readonly AnyPlugin[];
  readonly byId: ReadonlyMap<string, AnyPlugin>;
  readonly byOpType: ReadonlyMap<string, RegisteredOperation>;
  /** `{ pluginId: version }` for every registered plugin. */
  pluginVersions(): Record<string, number>;
  initialDocument(): Document;
  /** Validates and migrates an unknown value into an `EditLog`. Throws `SealpixelError`. */
  parseEditLog(value: unknown, options?: ParseOptions): EditLog;
  safeParseEditLog(value: unknown, options?: ParseOptions): ParseResult;
  /**
   * Runs the owning plugin's `validate` for one op against the document it
   * would apply to. Returns the violation message, or null.
   */
  validateOperation(op: Operation, document: Document, source: SourceDescriptor): string | null;
  /**
   * Runs every plugin's `validateDocument` over a compiled document. Returns
   * all violations; empty when the state satisfies the configured options.
   */
  validateDocument(
    document: Document,
    source: SourceDescriptor,
  ): { plugin: string; message: string }[];
  /** `{ pluginId: options }` for every plugin with options. */
  pluginOptions(): Record<string, unknown>;
  /** Ops that seed an empty log from option defaults, in stage order. */
  initialOps(source: SourceDescriptor): Omit<Operation, 'id'>[];
}

const SourceSchema = z.object({
  id: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  hash: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
  mimeType: z.string().optional(),
});

const AssetSchema = z
  .object({
    id: z.string().min(1),
    hash: z.string().regex(/^[0-9a-f]{64}$/),
    url: z.string().min(1).optional(),
  })
  .strict();

const LogShape = z.object({
  version: z.literal(1),
  source: SourceSchema,
  plugins: z.record(z.string(), z.number().int().positive()).default({}),
  assets: z.array(AssetSchema).max(1000).optional(),
  ops: z.array(z.unknown()).default([]),
});

export function createRegistry(plugins: readonly AnyPlugin[]): Registry {
  const byId = new Map<string, AnyPlugin>();
  const byOpType = new Map<string, RegisteredOperation>();
  for (const plugin of plugins) {
    if (byId.has(plugin.id)) {
      throw new SealpixelError('INVALID_EDIT_LOG', `plugin "${plugin.id}" registered twice`);
    }
    byId.set(plugin.id, plugin);
    for (const def of plugin.operations) {
      if (byOpType.has(def.type)) {
        throw new SealpixelError('INVALID_EDIT_LOG', `operation "${def.type}" registered twice`);
      }
      byOpType.set(def.type, { plugin, def });
    }
  }
  const sorted = [...plugins].sort(
    (a, b) => a.stage.order - b.stage.order || a.id.localeCompare(b.id),
  );
  const initialDocument = () =>
    Object.fromEntries(sorted.map((p) => [p.id, p.initialDocument])) as Document;

  const validateOperation = (
    op: Operation,
    document: Document,
    source: SourceDescriptor,
  ): string | null => {
    const entry = byOpType.get(op.type);
    if (!entry?.plugin.validate) return null;
    const slice = (document as Record<string, unknown>)[entry.plugin.id];
    return entry.plugin.validate(op, { options: entry.plugin.options, slice, document, source });
  };

  const validateDocument = (document: Document, source: SourceDescriptor) => {
    const out: { plugin: string; message: string }[] = [];
    for (const plugin of sorted) {
      if (!plugin.validateDocument) continue;
      const slice = (document as Record<string, unknown>)[plugin.id];
      const message = plugin.validateDocument(slice, { options: plugin.options, document, source });
      if (message) out.push({ plugin: plugin.id, message });
    }
    return out;
  };

  const safeParseEditLog = (value: unknown, options: ParseOptions = {}): ParseResult => {
    const shape = LogShape.safeParse(value);
    if (!shape.success) {
      return {
        ok: false,
        issues: shape.error.issues.map((i) => ({
          index: -1,
          code: 'INVALID_EDIT_LOG',
          message: `${i.path.join('.') || '(root)'}: ${i.message}`,
        })),
      };
    }
    const issues: ParseIssue[] = [];
    const ops: Operation[] = [];
    // Slices reduced so far, so constraints can look at the state an op applies to.
    const document = initialDocument() as Record<string, unknown>;
    const source = stripUndefined(shape.data.source) as SourceDescriptor;
    shape.data.ops.forEach((raw, index) => {
      const type =
        typeof raw === 'object' && raw !== null ? (raw as { type?: unknown }).type : undefined;
      if (options.tolerateUnknown && typeof type === 'string' && !byOpType.has(type)) {
        ops.push(raw as Operation);
        return;
      }
      const result = parseOperation(registry, raw, index, shape.data.plugins);
      if (!result.ok) {
        issues.push(result.issue);
        return;
      }
      const violation = validateOperation(result.op, document as Document, source);
      if (violation) {
        issues.push({ index, code: 'OPTION_VIOLATION', message: `op "${type}": ${violation}` });
        return;
      }
      ops.push(result.op);
      const id = result.entry.plugin.id;
      document[id] = result.entry.def.reduce(document[id], result.op);
    });
    if (issues.length > 0) return { ok: false, issues };
    // Every op of a registered plugin is now in its current schema. Record that
    // version, or the next parse migrates the ops again, including ops appended
    // since in the current schema.
    const plugins = { ...shape.data.plugins };
    for (const [id, written] of Object.entries(plugins)) {
      const plugin = byId.get(id);
      if (plugin && written < plugin.version) plugins[id] = plugin.version;
    }
    const log: EditLog = {
      version: 1,
      source: stripUndefined(shape.data.source) as SourceDescriptor,
      plugins,
      ...(shape.data.assets
        ? { assets: shape.data.assets.map((a) => stripUndefined(a) as AssetDeclaration) }
        : {}),
      ops,
    };
    return { ok: true, log };
  };

  const registry: Registry = {
    plugins: sorted,
    byId,
    byOpType,
    pluginVersions: () => Object.fromEntries(sorted.map((p) => [p.id, p.version])),
    pluginOptions: () =>
      Object.fromEntries(
        sorted.filter((p) => p.options !== undefined).map((p) => [p.id, p.options]),
      ),
    initialDocument,
    initialOps: (source) =>
      sorted.flatMap((p) => p.initialOps?.({ options: p.options, source }) ?? []),
    validateOperation,
    validateDocument,
    safeParseEditLog,
    parseEditLog: (value, options) => {
      const result = safeParseEditLog(value, options);
      if (result.ok) return result.log;
      const first = result.issues[0];
      throw new SealpixelError(
        errorCode(result.issues),
        first ? `${first.message}` : 'invalid edit log',
        result.issues,
      );
    },
  };
  return registry;
}

/** The error code of a failed parse, from its issues. */
function errorCode(issues: readonly ParseIssue[]): SealpixelErrorCode {
  return issues.every((i) => i.code === 'UNKNOWN_PLUGIN')
    ? 'UNKNOWN_PLUGIN'
    : issues.some((i) => i.code === 'OPTION_VIOLATION')
      ? 'OPTION_VIOLATION'
      : 'INVALID_EDIT_LOG';
}

type OperationResult =
  | { ok: true; op: Operation; entry: RegisteredOperation }
  | { ok: false; issue: ParseIssue };

/**
 * Checks the shape of one op the way a log parse checks it: a known type, the
 * migration from the plugin version in `written`, then the plugin's op schema.
 * The caller runs the plugin's `validate` on the result.
 */
function parseOperation(
  registry: Registry,
  raw: unknown,
  index: number,
  written: Readonly<Record<string, number>>,
): OperationResult {
  const type =
    typeof raw === 'object' && raw !== null ? (raw as { type?: unknown }).type : undefined;
  if (typeof type !== 'string') {
    return {
      ok: false,
      issue: { index, code: 'INVALID_EDIT_LOG', message: 'op has no string "type"' },
    };
  }
  const entry = registry.byOpType.get(type);
  if (!entry) {
    const pluginId = type.slice(0, type.lastIndexOf('.'));
    return {
      ok: false,
      issue: registry.byId.has(pluginId)
        ? { index, code: 'UNKNOWN_OPERATION', message: `unknown operation "${type}"` }
        : { index, code: 'UNKNOWN_PLUGIN', message: `plugin "${pluginId}" is not registered` },
    };
  }
  let candidate: unknown = raw;
  const version = written[entry.plugin.id];
  if (version !== undefined && version < entry.plugin.version) {
    if (!entry.def.migrate) {
      return {
        ok: false,
        issue: {
          index,
          code: 'INVALID_EDIT_LOG',
          message: `op "${type}" was written by ${entry.plugin.id} v${version}; v${entry.plugin.version} has no migration`,
        },
      };
    }
    candidate = entry.def.migrate(version, raw);
  }
  const parsed = entry.def.schema.safeParse
    ? entry.def.schema.safeParse(candidate)
    : tryParse(entry.def.schema.parse, candidate);
  if (!parsed.success) {
    return {
      ok: false,
      issue: {
        index,
        code: 'INVALID_EDIT_LOG',
        message: `op "${type}": ${describeError(parsed.error)}`,
      },
    };
  }
  return { ok: true, op: parsed.data as Operation, entry };
}

/**
 * Checks one op that is about to be appended to a log in the current plugin
 * versions, with the same checks as a log parse. Returns the parsed op. Throws
 * `SealpixelError` with the code that a log parse gives for the same op.
 */
export function parseAppendedOperation(
  registry: Registry,
  raw: unknown,
  document: Document,
  source: SourceDescriptor,
): Operation {
  // No plugin versions: the op is in the current schema and needs no migration.
  const result = parseOperation(registry, raw, 0, {});
  if (!result.ok) {
    throw new SealpixelError(errorCode([result.issue]), result.issue.message, [result.issue]);
  }
  const violation = registry.validateOperation(result.op, document, source);
  if (violation) {
    throw new SealpixelError('OPTION_VIOLATION', `${result.op.type}: ${violation}`);
  }
  return result.op;
}

function tryParse<T>(
  parse: (v: unknown) => T,
  value: unknown,
): { success: true; data: T } | { success: false; error: unknown } {
  try {
    return { success: true, data: parse(value) };
  } catch (error) {
    return { success: false, error };
  }
}

function describeError(error: unknown): string {
  if (error && typeof error === 'object' && 'issues' in error) {
    const issues = (error as { issues: { path: PropertyKey[]; message: string }[] }).issues;
    return issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
  }
  return error instanceof Error ? error.message : String(error);
}

function stripUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}
