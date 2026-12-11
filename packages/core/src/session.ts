/**
 * Headless editor session. Owns the edit log (as `History`), the derived
 * document, and a renderer. Every state change schedules a debounced preview
 * render on the working copy; stale results are discarded by version.
 */
import type { RgbaBuffer } from '@sealpixel/wasm';
import { type AssetResolver, webCryptoSha256, withAssets } from './assets.js';
import { compile } from './compile.js';
import { SealpixelError } from './errors.js';
import * as hist from './history.js';
import { InlineRenderer } from './inline-renderer.js';
import type { Geometry } from './plan.js';
import type { AnyPlugin, AssetDeclaration, Document } from './plugin.js';
import { createRegistry, parseAppendedOperation, type Registry } from './registry.js';
import type { Renderer } from './renderer.js';
import type { ExportResult } from './renderer-core.js';
import type { EditLog, History, Operation, OutputOptions, SourceDescriptor } from './types.js';

export type LoadSource = Uint8Array | ArrayBuffer | Blob | string;

export interface LoadOptions {
  /** Saved state to resume from (an `EditLog` or `{ log, index }`), validated through the registry. */
  editLog?: unknown;
  /** History position to resume at. Defaults to the end of the log. */
  index?: number;
  /** Source id. Defaults to the File name without extension, or `image`. */
  id?: string;
}

export interface SessionOptions {
  plugins: readonly AnyPlugin[];
  /** Defaults to an `InlineRenderer` built from `plugins`. Pass a `WorkerRenderer` in browsers. */
  renderer?: Renderer;
  /**
   * How much of the original stays in the browser. Default 16 megapixels and
   * 50e6 bytes, enough for a camera JPEG of 60 megapixels. An image above
   * `maxClientMegapixels` is not resident: the preview works on a working
   * copy, and `export` fails with `NOT_RESIDENT`: the host renders the
   * original elsewhere. An image above
   * `maxClientBytes` does not load at all (`TOO_LARGE`). The megapixel limit
   * reaches the renderer with every load, so a shared worker follows the
   * session that loads into it.
   */
  limits?: { maxClientMegapixels?: number; maxClientBytes?: number };
  preview?: { debounceMs?: number; enabled?: boolean };
  /**
   * The preview image. The session always decodes the original in WebAssembly
   * and downscales it itself. `maxSide` is the longest side for the default
   * renderer. Default 2048. A `renderer` passed in uses its own setting.
   */
  workingCopy?: { maxSide?: number };
  /** Fonts and images referenced by the log. Defaults to the plugins' declarations with relative urls. */
  assets?: AssetResolver;
  /**
   * How `download` hands bytes to the user. Defaults to an `<a download>`
   * click in browsers; required elsewhere.
   */
  saveFile?: (bytes: Uint8Array, filename: string, mimeType: string) => void | Promise<void>;
}

export interface PreviewState {
  image: RgbaBuffer;
  /** Geometry of the real output, whatever the stage shows. */
  geometry: Geometry;
  /**
   * Geometry of the log the preview image was rendered from. Equals
   * `geometry` without a preview transform; with one (a tool showing the
   * uncropped image) it describes the pixels on the stage, so the UI can map
   * preview pixels back to the source and keep the view steady.
   */
  viewGeometry: Geometry;
  /** Version of the history the preview reflects. */
  version: number;
}

export interface SessionState {
  status: 'empty' | 'loading' | 'ready' | 'error';
  source: SourceDescriptor | null;
  /** Whether full-resolution pixels are held client-side (local export possible). */
  resident: boolean;
  history: History;
  document: Document;
  /** Increments on every history change. */
  version: number;
  preview: PreviewState | null;
  previewPending: boolean;
  error: SealpixelError | null;
}

export interface ExportOptions {
  output: OutputOptions;
  embedEditLog?: boolean;
  upTo?: number;
}

export interface DownloadOptions extends Partial<ExportOptions> {
  filename?: string;
}

export interface EditorSession {
  readonly registry: Registry;
  /**
   * Loads an image, optionally resuming a saved state. On failure the session
   * stays on the previous image: the state and the renderer keep describing
   * it. When a newer `load` starts before this one finishes, this one rejects
   * with `ABORTED` and the newer one wins.
   */
  load(source: LoadSource, options?: LoadOptions): Promise<SourceDescriptor>;
  /**
   * Appends `op` at the current position. Checks it like a log parse does
   * and throws `SealpixelError` with the same code. An op without an `id` is
   * an error. An op whose `id` is already in the log is a no-op.
   */
  dispatch(op: Operation): void;
  undo(): void;
  redo(): void;
  /** Moves to `index`, clamped to the log. A non-finite index, such as `NaN`, changes nothing. */
  timeTravel(index: number): void;
  canUndo(): boolean;
  canRedo(): boolean;
  getState(): SessionState;
  getEditLog(): { log: EditLog; index: number };
  getDocument(): Document;
  subscribe(listener: (state: SessionState) => void): () => void;
  /** Forces a preview render now and resolves when it is applied. */
  renderPreview(): Promise<PreviewState>;
  /** Resolves when no preview render is pending. Resolves at once after `dispose`. */
  whenIdle(): Promise<void>;
  /**
   * Replaces the history with a saved state for the loaded image (controlled
   * mode). Validates through the registry and checks the source.
   */
  setEditLog(saved: unknown, index?: number): void;
  /**
   * Transforms the log before preview rendering only. Tools use it to show,
   * for example, the un-cropped image while the crop gizmo is active.
   */
  setPreviewTransform(transform: ((log: EditLog) => EditLog) | null): void;
  /**
   * The transform that `setPreviewTransform` set, or null. Two tools that set
   * the same function show the same view, so a host can tell whether a change
   * of tool changes what the preview shows.
   */
  getPreviewTransform(): ((log: EditLog) => EditLog) | null;
  /**
   * Renders a working-copy-sized image from the current log, transformed, and returns
   * it without touching the stage, the state or the history. Tools use it to
   * show what an edit the user has not made yet would look like: the filter
   * tool renders its thumbnails from the log with the filter removed, so a
   * chosen preset does not end up baked into the alternatives beside it.
   */
  renderDetached(
    transform: (log: EditLog) => EditLog,
    options?: { signal?: AbortSignal },
  ): Promise<RgbaBuffer>;
  /**
   * Registers an asset the user supplied (for example an uploaded sticker):
   * stores the bytes in the renderer and records the declaration in the log
   * so the log stays self-describing. Returns the declaration with its hash.
   */
  addAsset(bytes: Uint8Array, options?: { id?: string; url?: string }): Promise<AssetDeclaration>;
  /**
   * Renders the full resolution in the browser. Throws `NOT_RESIDENT` when the
   * image is above `maxClientMegapixels`: the host then renders the original
   * elsewhere, from the log that `getEditLog()` returns.
   */
  export(options: ExportOptions): Promise<ExportResult>;
  /** Exports like `export` and hands the file to `saveFile`. */
  download(options?: DownloadOptions): Promise<{ filename: string; result: ExportResult }>;
  /**
   * Stops the previews and settles every pending `whenIdle`. After it, every
   * method that needs the renderer fails with `ABORTED`.
   */
  dispose(): void;
}

const hashMismatch = () =>
  new SealpixelError(
    'SOURCE_MISMATCH',
    'the saved edit log belongs to a different image (hash differs)',
  );

const supersededError = () => new SealpixelError('ABORTED', 'a newer load() replaced this one');

const disposedError = () =>
  new SealpixelError('ABORTED', 'the session is disposed; create a new session');

const EXT: Record<OutputOptions['format'], string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

export function createEditorSession(options: SessionOptions): EditorSession {
  const registry = createRegistry(options.plugins);
  const maxClientMegapixels = options.limits?.maxClientMegapixels ?? 16;
  const maxClientBytes = options.limits?.maxClientBytes ?? 50e6;
  const renderer =
    options.renderer ??
    new InlineRenderer({
      plugins: options.plugins,
      maxClientMegapixels,
      workingCopyMaxSide: options.workingCopy?.maxSide ?? 2048,
    });
  // A renderer handed in by the host outlives this session: hosts reuse it across sessions.
  const ownsRenderer = options.renderer === undefined;
  const debounceMs = options.preview?.debounceMs ?? 80;
  const previewEnabled = options.preview?.enabled ?? true;

  const listeners = new Set<(state: SessionState) => void>();
  const emptyHistory = () =>
    hist.createHistory({
      version: 1,
      source: { id: '', width: 1, height: 1 },
      plugins: registry.pluginVersions(),
      ops: [],
    });
  let state: SessionState = {
    status: 'empty',
    source: null,
    resident: false,
    history: emptyHistory(),
    document: registry.initialDocument(),
    version: 0,
    preview: null,
    previewPending: false,
    error: null,
  };

  let previewTransform: ((log: EditLog) => EditLog) | null = null;
  /**
   * The image that `state.source` describes and the renderer holds, with its
   * original bytes to restore the renderer after a failed load. Changes only
   * together with `state.source`.
   */
  let committed: { bytes: Uint8Array; id: string } | null = null;
  /** Increments on every `load`. A load that sees a newer one gives up. */
  let loadGeneration = 0;
  /** Serializes the part of `load` that switches the renderer. */
  let loadQueue: Promise<unknown> = Promise.resolve();
  /** Bytes of assets added through `addAsset`, re-put after a renderer reload. */
  const localAssets = new Map<string, Uint8Array>();
  const resolver: AssetResolver | undefined = options.assets
    ? {
        declarations: () => options.assets?.declarations() ?? [],
        resolve: async (id) =>
          localAssets.get(id) ?? (await (options.assets as AssetResolver).resolve(id)),
      }
    : undefined;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inflight: { version: number; controller: AbortController } | null = null;
  let idleResolvers: (() => void)[] = [];
  let disposed = false;
  /**
   * The version at which a load failed. The preview of the restored image
   * keeps the load error on the stage. A later edit changes the version, and
   * its preview clears the error as before.
   */
  let failedLoadVersion = -1;

  const emit = () => {
    for (const l of listeners) l(state);
  };
  const set = (patch: Partial<SessionState>) => {
    state = { ...state, ...patch };
    emit();
  };
  const settleIdle = () => {
    if (!state.previewPending && !timer && !inflight) {
      const resolvers = idleResolvers;
      idleResolvers = [];
      for (const r of resolvers) r();
    }
  };

  const setHistory = (history: History) => {
    if (history === state.history) return;
    set({
      history,
      document: compile(hist.current(history), registry),
      version: state.version + 1,
    });
    schedulePreview();
  };

  function schedulePreview(): void {
    if (disposed || !previewEnabled || state.status !== 'ready') return;
    if (timer) clearTimeout(timer);
    set({ previewPending: true });
    timer = setTimeout(() => {
      timer = null;
      void runPreview();
    }, debounceMs);
  }

  async function runPreview(): Promise<PreviewState | null> {
    if (state.status !== 'ready') {
      set({ previewPending: false });
      settleIdle();
      return null;
    }
    inflight?.controller.abort();
    const version = state.version;
    const controller = new AbortController();
    inflight = { version, controller };
    const base = hist.current(state.history);
    const log = previewTransform ? previewTransform(base) : base;
    try {
      const [image, geometry, viewGeometry] = await Promise.all([
        withAssets(
          () => renderer.render({ log, target: 'workingCopy', signal: controller.signal }),
          resolver,
          (id, bytes) => renderer.putAsset(id, bytes),
        ),
        // Geometry always describes the real output, even when a preview
        // transform shows something else on the stage.
        renderer.geometry({ log: base, target: 'workingCopy' }),
        // The stage needs the geometry of what it shows to keep the view steady.
        previewTransform ? renderer.geometry({ log, target: 'workingCopy' }) : null,
      ]);
      if (disposed || controller.signal.aborted || version !== state.version) {
        // With previews disabled no later render clears `inflight`, so a stale
        // result has to, or `whenIdle` never resolves.
        if (inflight?.controller === controller) inflight = null;
        settleIdle();
        return null;
      }
      const preview = { image, geometry, viewGeometry: viewGeometry ?? geometry, version };
      inflight = null;
      set({
        preview,
        previewPending: false,
        error: version === failedLoadVersion ? state.error : null,
      });
      settleIdle();
      return preview;
    } catch (error) {
      if (inflight?.controller === controller) inflight = null;
      const e = SealpixelError.from(error);
      // Only an abort that the session caused has a successor that settles
      // `previewPending`. An abort from elsewhere, such as a shared renderer
      // that its host disposed, is reported like any other failure.
      if ((e.name === 'ABORTED' && controller.signal.aborted) || version !== state.version) {
        settleIdle();
        return null;
      }
      set({ previewPending: false, error: e });
      settleIdle();
      return null;
    }
  }

  async function renderDetached(
    transform: (log: EditLog) => EditLog,
    options?: { signal?: AbortSignal },
  ): Promise<RgbaBuffer> {
    ensureAlive();
    if (state.status !== 'ready') {
      throw new SealpixelError('NO_SOURCE', 'renderDetached needs a loaded image');
    }
    const log = transform(hist.current(state.history));
    return withAssets(
      () =>
        renderer.render({
          log,
          target: 'workingCopy',
          ...(options?.signal ? { signal: options.signal } : {}),
        }),
      resolver,
      (id, bytes) => renderer.putAsset(id, bytes),
    );
  }

  async function readBytes(
    source: LoadSource,
  ): Promise<{ bytes: Uint8Array; name: string | null }> {
    if (source instanceof Uint8Array) return { bytes: source, name: null };
    if (source instanceof ArrayBuffer) return { bytes: new Uint8Array(source), name: null };
    if (typeof source === 'string') {
      const res = await fetch(source);
      if (!res.ok) throw new SealpixelError('DECODE_FAILED', `${source}: HTTP ${res.status}`);
      return {
        bytes: new Uint8Array(await res.arrayBuffer()),
        // The query and the fragment are not part of the file name.
        name: source.split(/[?#]/, 1)[0]?.split('/').pop() ?? null,
      };
    }
    // A Blob knows its size: refuse a large one before reading it into memory.
    if (source.size > maxClientBytes) throw tooLarge(source.size);
    const name =
      'name' in source && typeof (source as File).name === 'string' ? (source as File).name : null;
    return { bytes: new Uint8Array(await source.arrayBuffer()), name };
  }

  /**
   * Decodes the original in WebAssembly. The renderer keeps the full image
   * only within `maxClientMegapixels`; the preview always uses the working copy.
   */
  function loadInto(bytes: Uint8Array, id: string) {
    return renderer.load(bytes, id, { maxClientMegapixels });
  }

  function resolveSavedState(saved: unknown): { log: EditLog; index: number | undefined } {
    const wrapped = saved as { log?: unknown; index?: unknown };
    const raw = wrapped && typeof wrapped === 'object' && 'log' in wrapped ? wrapped.log : saved;
    const log = registry.parseEditLog(raw);
    const index = typeof wrapped?.index === 'number' ? wrapped.index : undefined;
    return { log, index };
  }

  function tooLarge(byteLength: number): SealpixelError {
    return new SealpixelError(
      'TOO_LARGE',
      `${byteLength} bytes exceed the client limit of ${maxClientBytes}`,
    );
  }

  /** Runs `task` after every renderer switch that started before it. */
  function exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = loadQueue.then(task);
    loadQueue = run.catch(() => {});
    return run;
  }

  /**
   * Puts the committed image back into the renderer after a load switched it
   * and then failed. If that fails too, the session drops to `empty`: a state
   * that names an image the renderer does not hold renders wrong pixels.
   */
  async function restoreCommitted(): Promise<void> {
    // Nothing committed: the state is `empty` and nothing renders. A disposed
    // session renders nothing either.
    if (!committed || disposed) return;
    try {
      await loadInto(committed.bytes, committed.id);
    } catch {
      committed = null;
      set({
        status: 'empty',
        source: null,
        resident: false,
        history: emptyHistory(),
        document: registry.initialDocument(),
        version: state.version + 1,
        preview: null,
      });
    }
  }

  /** History for a saved state resumed on a freshly loaded image. Throws `SOURCE_MISMATCH`. */
  function savedHistory(
    saved: { log: EditLog; index: number | undefined },
    descriptor: SourceDescriptor,
    index: number | undefined,
  ): History {
    const { log } = saved;
    if (log.source.hash !== undefined && log.source.hash !== descriptor.hash) {
      throw hashMismatch();
    }
    if (log.source.width !== descriptor.width || log.source.height !== descriptor.height) {
      throw new SealpixelError(
        'SOURCE_MISMATCH',
        `the saved edit log expects ${log.source.width}x${log.source.height}, image is ${descriptor.width}x${descriptor.height}`,
      );
    }
    return hist.createHistory(
      {
        ...log,
        source: {
          ...log.source,
          hash: descriptor.hash ?? log.source.hash,
        } as SourceDescriptor,
      },
      index ?? saved.index ?? log.ops.length,
    );
  }

  const session: EditorSession = {
    registry,

    async load(source, loadOptions = {}) {
      ensureAlive();
      const generation = ++loadGeneration;
      const superseded = () => generation !== loadGeneration;
      if (timer) clearTimeout(timer);
      timer = null;
      inflight?.controller.abort();
      inflight = null;
      set({ status: 'loading', error: null, preview: null, previewPending: false });
      try {
        const { bytes, name } = await readBytes(source);
        if (superseded()) throw supersededError();
        if (bytes.byteLength > maxClientBytes) throw tooLarge(bytes.byteLength);
        const id = loadOptions.id ?? (name ? name.replace(/\.[^.]+$/, '') : 'image');
        // Validate what can be validated before the renderer switches.
        const saved =
          loadOptions.editLog === undefined ? null : resolveSavedState(loadOptions.editLog);
        if (saved?.log.source.hash !== undefined) {
          if (saved.log.source.hash !== (await webCryptoSha256(bytes))) throw hashMismatch();
          if (superseded()) throw supersededError();
        }
        return await exclusive(async () => {
          if (superseded()) throw supersededError();
          ensureAlive();
          const loaded = await loadInto(bytes, id);
          // The renderer holds the new image now. Until the state commits to
          // it, any failure puts the renderer back on the committed image.
          try {
            if (superseded()) throw supersededError();
            ensureAlive();
            const descriptor = loaded.descriptor;
            const history = saved
              ? savedHistory(saved, descriptor, loadOptions.index)
              : hist.createHistory({
                  version: 1,
                  source: descriptor,
                  plugins: registry.pluginVersions(),
                  ops: [],
                });
            const document = compile(hist.current(history), registry);
            committed = { bytes, id };
            set({
              status: 'ready',
              source: descriptor,
              resident: loaded.resident,
              history,
              document,
              version: state.version + 1,
              preview: null,
              error: null,
            });
            schedulePreview();
            return descriptor;
          } catch (error) {
            await restoreCommitted();
            throw error;
          }
        });
      } catch (error) {
        const e = SealpixelError.from(error);
        // Only the newest load reports into the state. It waits for the
        // renderer switches ahead of it, so the state never says `ready` while
        // an older load still holds the renderer on another image.
        await exclusive(async () => {
          if (superseded()) return;
          set({ status: state.source ? 'ready' : 'empty', error: e });
          // `load` dropped the preview. The renderer holds the previous image
          // again, so the stage shows it again.
          failedLoadVersion = state.version;
          schedulePreview();
        });
        throw e;
      }
    },

    dispatch(op) {
      ensureReady();
      const id = (op as { id?: unknown } | null)?.id;
      if (typeof id !== 'string' || id === '') {
        throw new SealpixelError('INVALID_EDIT_LOG', 'op has no non-empty string "id"');
      }
      // A retried op is a no-op before any check: its first dispatch already
      // passed them, and the state it applied to may be gone.
      if (state.history.log.ops.some((existing) => existing.id === id)) return;
      const parsed = parseAppendedOperation(
        registry,
        op,
        state.document,
        state.source as SourceDescriptor,
      );
      setHistory(hist.dispatch(state.history, parsed));
    },
    undo() {
      setHistory(hist.undo(state.history));
    },
    redo() {
      setHistory(hist.redo(state.history));
    },
    timeTravel(index) {
      setHistory(hist.timeTravel(state.history, index));
    },
    canUndo: () => hist.canUndo(state.history),
    canRedo: () => hist.canRedo(state.history),
    getState: () => state,
    getEditLog: () => ({ log: state.history.log, index: state.history.index }),
    getDocument: () => state.document,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async renderPreview() {
      ensureReady();
      if (timer) clearTimeout(timer);
      timer = null;
      const result = await runPreview();
      if (result) return result;
      if (state.preview && state.preview.version === state.version) return state.preview;
      throw state.error ?? new SealpixelError('ABORTED', 'preview superseded');
    },

    whenIdle() {
      if (disposed || (!state.previewPending && !timer && !inflight)) return Promise.resolve();
      return new Promise((resolve) => idleResolvers.push(resolve));
    },

    setEditLog(saved, index) {
      ensureReady();
      const descriptor = state.source as SourceDescriptor;
      const resolved = resolveSavedState(saved);
      const log = resolved.log;
      if (
        log.source.hash !== undefined &&
        descriptor.hash !== undefined &&
        log.source.hash !== descriptor.hash
      ) {
        throw new SealpixelError(
          'SOURCE_MISMATCH',
          'the edit log belongs to a different image (hash differs)',
        );
      }
      if (log.source.width !== descriptor.width || log.source.height !== descriptor.height) {
        throw new SealpixelError('SOURCE_MISMATCH', 'the edit log has different source dimensions');
      }
      setHistory(
        hist.createHistory(
          { ...log, source: descriptor },
          index ?? resolved.index ?? log.ops.length,
        ),
      );
    },

    renderDetached,
    getPreviewTransform() {
      return previewTransform;
    },

    setPreviewTransform(transform) {
      previewTransform = transform;
      set({ version: state.version + 1 });
      schedulePreview();
    },

    async addAsset(bytes, assetOptions = {}) {
      ensureReady();
      const hash = await webCryptoSha256(bytes);
      const declaration: AssetDeclaration = {
        id: assetOptions.id ?? `asset.${hash.slice(0, 16)}`,
        hash,
        ...(assetOptions.url === undefined ? {} : { url: assetOptions.url }),
      };
      await renderer.putAsset(declaration.id, bytes);
      localAssets.set(declaration.id, bytes);
      const existing = state.history.log.assets ?? [];
      if (!existing.some((a) => a.id === declaration.id)) {
        const log: EditLog = { ...state.history.log, assets: [...existing, declaration] };
        set({ history: { ...state.history, log } });
      }
      return declaration;
    },

    async export(exportOptions) {
      ensureReady();
      if (!state.resident) {
        throw new SealpixelError(
          'NOT_RESIDENT',
          `the image is larger than maxClientMegapixels (${maxClientMegapixels}), so its full resolution is not in the browser; render the original outside the browser with the log from getEditLog()`,
        );
      }
      const log = state.history.log;
      const upTo = exportOptions.upTo ?? state.history.index;
      const violations = registry.validateDocument(
        upTo === state.history.index ? state.document : compile(log, registry, upTo),
        log.source,
      );
      if (violations.length > 0) {
        throw new SealpixelError(
          'OPTION_VIOLATION',
          violations.map((v) => `${v.plugin}: ${v.message}`).join('; '),
          violations,
        );
      }
      return renderer.export({
        log,
        output: exportOptions.output,
        upTo,
        ...(exportOptions.embedEditLog === undefined
          ? {}
          : { embedEditLog: exportOptions.embedEditLog }),
      });
    },

    async download(downloadOptions = {}) {
      ensureReady();
      const output = downloadOptions.output ?? { format: 'image/png' };
      const exportOptions: ExportOptions = {
        output,
        ...(downloadOptions.embedEditLog === undefined
          ? {}
          : { embedEditLog: downloadOptions.embedEditLog }),
        ...(downloadOptions.upTo === undefined ? {} : { upTo: downloadOptions.upTo }),
      };
      const save = options.saveFile ?? browserSaveFile;
      const result = await session.export(exportOptions);
      const filename =
        downloadOptions.filename ??
        `${state.source?.id ?? 'image'}-${result.hash.slice(0, 8)}.${EXT[output.format]}`;
      await save(result.bytes, filename, result.mimeType);
      return { filename, result };
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      if (timer) clearTimeout(timer);
      timer = null;
      inflight?.controller.abort();
      inflight = null;
      listeners.clear();
      // No preview runs any more: settle every `whenIdle` that waits for one.
      set({ previewPending: false });
      settleIdle();
      if (ownsRenderer) renderer.dispose();
    },
  };

  function ensureAlive(): void {
    if (disposed) throw disposedError();
  }

  function ensureReady(): void {
    ensureAlive();
    if (state.status !== 'ready') throw new SealpixelError('NO_SOURCE', 'load an image first');
  }

  return session;
}

/** Default `saveFile`: an `<a download>` click, with the share sheet as a fallback on iOS Safari. */
export async function browserSaveFile(
  bytes: Uint8Array,
  filename: string,
  mimeType: string,
): Promise<void> {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    throw new SealpixelError(
      'DOWNLOAD_UNSUPPORTED',
      'no DOM available; pass saveFile to createEditorSession',
    );
  }
  const blob = new Blob([bytes as BlobPart], { type: mimeType });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent);
  if (
    isIOS &&
    typeof File !== 'undefined' &&
    nav.canShare?.({ files: [new File([blob], filename, { type: mimeType })] })
  ) {
    await navigator.share({ files: [new File([blob], filename, { type: mimeType })] });
    return;
  }
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}
