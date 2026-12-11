/**
 * Plugin contract. These are types only; `@sealpixel/plugin-sdk` provides the
 * `definePlugin` / `defineOperation` helpers and deterministic math, and
 * `@sealpixel/core` provides the registry that consumes plugins.
 */
import type { RgbaBuffer } from '@sealpixel/wasm';
import type { Size, Stage } from './plan.js';
import type { Operation, OperationBase, SourceDescriptor } from './types.js';

/** Augmented by plugins: `declare module '@sealpixel/core' { interface DocumentRegistry { finetune: FinetuneDoc } }`. */
// biome-ignore lint/suspicious/noEmptyInterface: augmentation target
export interface DocumentRegistry {}
/** Derived state: one slice per plugin, keyed by plugin id. */
export type Document = { [K in keyof DocumentRegistry]: DocumentRegistry[K] };

/** Runtime validator for one operation. Structural so any zod-like schema works. */
export interface OperationSchema<Op> {
  /** Returns the parsed value or throws. */
  parse(value: unknown): Op;
  /** Optional non-throwing variant used for aggregated error reporting. */
  safeParse?(value: unknown): { success: true; data: Op } | { success: false; error: unknown };
}

export interface OperationDef<Doc, Op extends OperationBase<string> = OperationBase<string>> {
  type: Op['type'];
  schema: OperationSchema<Op>;
  /** Pure: returns the plugin's next document slice. */
  reduce: (slice: Doc, op: Op) => Doc;
  /**
   * Upgrades an op written by an older plugin version. Called with the raw
   * value before validation. Return the op in the current shape.
   */
  migrate?: (fromVersion: number, op: unknown) => unknown;
}

export interface PlanContext {
  /** The plugin's resolved options (see `SealpixelPlugin.options`). */
  options?: unknown;
  /** Logical (full-resolution) size at this stage's input. */
  logical: Size;
  /** Actual buffer size at this stage's input. */
  actual: Size;
  /** `actual.width / logical.width`. */
  scale: number;
  /** `truth` or `preview`. Plugins may cheapen work in preview. */
  mode: 'truth' | 'preview';
}

/**
 * Parameters a plugin contributes to its stage. For a core kernel this is the
 * core stage minus `kind`; stages with the same name are shallow-merged in
 * plugin order, which is how finetune and filter share one `color` stage.
 */
export type StageParams = Record<string, unknown>;

export interface KernelContext {
  logical: Size;
  actual: Size;
  scale: number;
  mode: 'truth' | 'preview';
  /** Resolves a declared asset by id; throws if unknown or hash mismatch. */
  asset: (id: string) => Uint8Array;
  signal: AbortSignal;
}

export type KernelDef =
  /** First-party only: the kernel is compiled into the core wasm. */
  | { kind: 'core' }
  /** Plain JavaScript. Determinism is the author's responsibility. */
  | {
      kind: 'js';
      run: (
        image: RgbaBuffer,
        params: StageParams,
        ctx: KernelContext,
      ) => RgbaBuffer | Promise<RgbaBuffer>;
    }
  /** Separate WebAssembly module implementing the kernel ABI. */
  | { kind: 'wasm'; module: () => Promise<WebAssembly.Module>; export?: string };

export interface AssetDeclaration {
  id: string;
  /** sha256 of the bytes; the resolver verifies it on both client and server. */
  hash: string;
  /** Where the default resolver fetches it from. */
  url?: string;
}

/**
 * UI contribution. Consumed by `@sealpixel/ui`, which calls the functions with
 * its `UiToolContext`. Parameters are typed `never` here so a plugin can
 * declare the context shape it needs without depending on the UI package.
 */
export interface ToolDef {
  id?: string;
  icon: unknown;
  /** i18n key or literal label. */
  label: string;
  panel: (ctx: never) => unknown;
  overlay?: (ctx: never) => unknown;
  activate?: (ctx: never) => void;
  deactivate?: (ctx: never) => void;
  shortcuts?: Record<string, (ctx: never) => void>;
  /** A key that makes this tool the active one, as the `code` of the key: `KeyC`. */
  hotkey?: string;
  preview?: (ctx: never) => PreviewHint;
}

export type PreviewHint = { css: string } | { none: true };

export interface ToolContext {
  document: Document;
  dispatch: (op: Operation) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
}

/** Runtime validator for a plugin's options. Structural so any zod-like schema works. */
export interface OptionsSchema<Options> {
  parse(value: unknown): Options;
  safeParse?(value: unknown): { success: true; data: Options } | { success: false; error: unknown };
}

/** Context handed to `validate`: the resolved options and the slice before the op. */
export interface ValidateContext<Doc, Options> {
  options: Options;
  slice: Doc;
  /** All slices as reduced so far. */
  document: Document;
  /** The source image the log belongs to (dimensions in pixels). */
  source: SourceDescriptor;
}

export interface ValidateDocumentContext<Options> {
  options: Options;
  document: Document;
  source: SourceDescriptor;
}

export interface SealpixelPlugin<Id extends string = string, Doc = unknown, Options = unknown> {
  /** Namespaced id such as `acme.invert`. Op types are `<id>.<verb>`. */
  id: Id;
  /** Bumped when the op schema or the kernel output changes. */
  version: number;
  // biome-ignore lint/suspicious/noExplicitAny: heterogeneous op types are erased at the registry boundary
  operations: ReadonlyArray<OperationDef<Doc, any>>;
  initialDocument: Doc;
  stage: { name: string; order: number };
  /** Returns this plugin's stage parameters, or `null` to contribute nothing. */
  toPlan: (slice: Doc, ctx: PlanContext) => StageParams | null;
  kernel: KernelDef;
  tool?: () => Promise<ToolDef>;
  assets?: AssetDeclaration[];
  /**
   * Resolved options: defaults merged with what `configure()` received.
   * Options tune behaviour and constrain edits; they never carry pixel data
   * so a render never depends on them.
   */
  options?: Options;
  /** Validates a full options object. Used by `configure()` and the docs generator. */
  optionsSchema?: OptionsSchema<Options>;
  /** One-line descriptions per top-level option key, for generated documentation. */
  optionsDescribe?: Readonly<Record<string, string>>;
  /** The defaults `configure()` merges over. */
  optionsDefaults?: Options;
  /** Returns a new plugin instance with `partial` merged over the current options. */
  configure?: (partial: Partial<Options>) => SealpixelPlugin<Id, Doc, Options>;
  /**
   * Constraint check for one operation against the options. Return a message
   * to reject the op (`OPTION_VIOLATION`), or null to accept. Runs in
   * `parseEditLog`, in `session.dispatch` and on the server.
   */
  validate?: (op: Operation, ctx: ValidateContext<Doc, Options>) => string | null;
  /**
   * Constraint check for the final state, for example a locked watermark that
   * must be present. Runs before export and before every server render.
   */
  validateDocument?: (slice: Doc, ctx: ValidateDocumentContext<Options>) => string | null;
  /**
   * Operations the editor dispatches when a source loads with an empty log,
   * so option defaults (a default preset, a locked watermark) become part of
   * the log instead of hidden state. Ids are assigned by the caller.
   */
  initialOps?: (ctx: { options: Options; source: SourceDescriptor }) => Omit<Operation, 'id'>[];
}

/**
 * A plugin with its document type erased. Registries accept this so plugins
 * with concrete `Doc` types can be mixed in one array.
 */
// biome-ignore lint/suspicious/noExplicitAny: erased at the registry boundary
export type AnyPlugin = SealpixelPlugin<string, any, any>;

/** Core stage kinds a `kernel: { kind: 'core' }` plugin may target. */
export type CoreStageName = Stage['kind'];
