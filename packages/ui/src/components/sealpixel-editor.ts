import {
  type AnyPlugin,
  type AssetResolver,
  canonicalJson,
  configurePlugins,
  createAssetResolver,
  createEditorSession,
  type EditorSession,
  type ExportResult,
  type OutputOptions,
  type PluginOptionsMap,
  type Renderer,
  SealpixelError,
  type SessionOptions,
  type SessionState,
  type SourceDescriptor,
} from '@sealpixel/core';
import { defaultPlugins } from '@sealpixel/plugins';
import { html, LitElement, nothing, type TemplateResult } from 'lit';
import { HistoryShortcutsController } from '../controllers/history-shortcuts-controller.js';
import { SessionController } from '../controllers/session-controller.js';
import { ToolShortcutsController } from '../controllers/tool-shortcuts-controller.js';
import { createI18n, type Dictionary, type I18n } from '../i18n.js';
import { resolveLocale } from '../locales/index.js';
import { base, tokens } from '../theme.js';
import type { UiTool, UiToolContext } from '../tool.js';
import { toolsFor } from '../tools/index.js';
import { bindToolContext } from '../tools/instance-state.js';
import { screenVector } from '../view-mapping.js';
import { renderEmpty } from './editor/empty-state.js';
import { jsonAttribute } from './editor/json-attribute.js';
import { syncPanelFill } from './editor/panel-fit.js';
import { editorStyles } from './editor/styles.js';
import { formatBytes, renderToast } from './editor/toast.js';
import type { SealpixelStage } from './sealpixel-stage.js';

export type EditorSource = File | Blob | Uint8Array | string;

/**
 * The default editor. Headless `EditorSession` underneath; this element adds
 * the responsive shell, tools and events.
 *
 * Events: `sealpixel:ready`, `sealpixel:load`, `sealpixel:change` ({ log, index }),
 * `sealpixel:process` (ExportResult), `sealpixel:error` (SealpixelError).
 */
export class SealpixelEditor extends LitElement {
  static override styles = [tokens, base, editorStyles];

  static override properties = {
    plugins: { attribute: false },
    pluginOptions: {
      attribute: 'plugin-options',
      converter: jsonAttribute<PluginOptionsMap>('plugin-options'),
    },
    session: { attribute: false },
    renderer: { attribute: false },
    assets: { attribute: false },
    limits: {
      attribute: 'limits',
      converter: jsonAttribute<NonNullable<SessionOptions['limits']>>('limits'),
    },
    src: { attribute: false },
    editLog: { attribute: false },
    defaultEditLog: { attribute: false },
    output: { attribute: false },
    theme: { type: String, reflect: true },
    locale: { type: String },
    dictionary: { attribute: false },
    tools: { attribute: false },
    activeTool: { type: String, attribute: 'active-tool' },
    showExport: { type: String, attribute: 'show-export' },
    showDownload: { type: String, attribute: 'show-download' },
    showHistory: { type: String, attribute: 'show-history' },
    downloadLabel: { type: String, attribute: 'download-label' },
    _busy: { state: true },
    _processListeners: { state: true },
    _toast: { state: true },
    _dragover: { state: true },
    _wide: { state: true },
    _pluginTools: { state: true },
  };

  declare plugins: readonly AnyPlugin[] | null;
  /** `{ pluginId: partialOptions }` applied to `plugins` (or the defaults) through each plugin's `configure()`. */
  declare pluginOptions: PluginOptionsMap | null;
  declare session: EditorSession | null;
  declare renderer: Renderer | null;
  /** Fonts and images. Defaults to a fetch resolver over the plugins' declarations. */
  declare assets: AssetResolver | null;
  /**
   * How much of the original stays in the browser; `SessionOptions['limits']`
   * (JSON in the attribute). Above `maxClientMegapixels` (16 by default) the
   * image is not resident: Export and Download are disabled, and the host
   * renders the original outside the browser.
   */
  declare limits: SessionOptions['limits'] | null;
  declare src: EditorSource | null;
  /** Controlled mode: the host owns the log. */
  declare editLog: unknown;
  /** Uncontrolled: applied once on load. */
  declare defaultEditLog: unknown;
  declare output: OutputOptions;
  declare theme: 'dark' | 'light' | 'auto';
  declare locale: string;
  /** Overrides the shipped dictionary for `locale`; shipped locales resolve automatically. */
  declare dictionary: Dictionary | null;
  declare tools: Record<string, UiTool> | null;
  declare activeTool: string | null;
  /**
   * When the Export button is shown. `auto` (default) shows it only while a
   * `sealpixel:process` listener is attached, because Export hands the result to
   * the host and does nothing visible otherwise. Download is always shown.
   */
  declare showExport: 'auto' | 'always' | 'never';
  /** `always` (default) or `never`. Hosts that only consume `sealpixel:process` hide the button. */
  declare showDownload: 'always' | 'never';
  /** `all` (default), `buttons` (undo and redo, no timeline) or `none` (also disables the undo/redo shortcuts). */
  declare showHistory: 'all' | 'buttons' | 'none';
  /** Custom text for the Download button; the localized label when null. */
  declare downloadLabel: string | null;
  declare _busy: boolean;
  declare _processListeners: number;
  declare _toast: { text: string; hash: string } | null;
  declare _dragover: boolean;
  declare _wide: boolean;
  /** Tools loaded from `plugin.tool()`, keyed by plugin id. */
  declare _pluginTools: Record<string, UiTool>;
  private resizeObserver: ResizeObserver | null = null;
  private toolLoads = new Set<string>();

  /**
   * Used when no `renderer` property is set. `@sealpixel/element` installs a
   * factory that starts the bundled worker; without it the editor renders inline.
   */
  static defaultRendererFactory: ((plugins: readonly AnyPlugin[]) => Renderer) | null = null;

  private readonly ctl = new SessionController(this, null);
  private i18n: I18n = createI18n('en');
  private ownsSession = false;
  private lastEmittedVersion = -1;
  private lastAppliedControlled = '';
  private hint: Parameters<UiToolContext['hint']>[0] = null;
  private previousTool: UiTool | null = null;
  /**
   * Set from a tool switch that changes what the stage shows, until the new
   * preview lands. The stage keeps the overlay and the clip of the tool that
   * the user left, so the frame or the shapes of the new tool never lie on a
   * picture they do not fit.
   */
  private heldView: {
    preview: SessionState['preview'];
    overlay: TemplateResult | null;
    clip?: string;
  } | null = null;
  private lastOverlay: TemplateResult | null = null;
  /** The id of the tool that was active before the current one. */
  private lastToolId: string | null = null;
  /** The source the tools last heard about; `load` replaces the object, so identity is the guard. */
  private lastSource: SourceDescriptor | null = null;
  private loadedSrc: EditorSource | null = null;
  /** The edit log of a session released while the element was out of the document. */
  private detachedLog: { log: unknown; index: number } | null = null;
  /** Whether the owned session was released while the element was out of the document. */
  private released = false;

  constructor() {
    super();
    // The controller registers itself with the element; nothing else needs it.
    new HistoryShortcutsController(this, {
      session: () => this.ctl.session,
      showHistory: () => this.showHistory,
    });
    new ToolShortcutsController(this, {
      ready: () => this.ctl.state?.status === 'ready',
      tools: () => this.currentTools(),
      active: () => this.activeTool,
      run: (action) => {
        const state = this.ctl.state;
        if (state) action(this.toolContext(state));
      },
      activate: (id) => {
        this.activeTool = id;
      },
    });
    this.plugins = null;
    this.pluginOptions = null;
    this.session = null;
    this.renderer = null;
    this.assets = null;
    this.limits = null;
    this.src = null;
    this.editLog = undefined;
    this.defaultEditLog = undefined;
    this.output = { format: 'image/png' };
    this.theme = 'dark';
    this.locale = 'en';
    this.dictionary = null;
    this.tools = null;
    this.activeTool = null;
    this.showExport = 'auto';
    this.showDownload = 'always';
    this.showHistory = 'all';
    this.downloadLabel = null;
    this._busy = false;
    this._processListeners = 0;
    this._toast = null;
    this._dragover = false;
    this._wide = false;
    this._pluginTools = {};
  }

  // Export hands the result to the host, so the button is shown only while
  // someone listens for `sealpixel:process`. Listener counts are tracked here.
  override addEventListener<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (this: HTMLElement, ev: HTMLElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  override addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ): void;
  override addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | ((ev: Event) => unknown),
    options?: boolean | AddEventListenerOptions,
  ): void {
    super.addEventListener(type, listener as EventListenerOrEventListenerObject, options);
    if (type === 'sealpixel:process') this._processListeners += 1;
  }

  override removeEventListener<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (this: HTMLElement, ev: HTMLElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  override removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | EventListenerOptions,
  ): void;
  override removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | ((ev: Event) => unknown),
    options?: boolean | EventListenerOptions,
  ): void {
    super.removeEventListener(type, listener as EventListenerOrEventListenerObject, options);
    if (type === 'sealpixel:process' && this._processListeners > 0) this._processListeners -= 1;
  }

  /** A renderer the editor made through the factory dies with the session; a host's renderer lives on. */
  private disposeOwnedRenderer(): void {
    if (this.sessionRenderer && this.sessionRenderer !== this.renderer) {
      this.sessionRenderer.dispose();
    }
    this.sessionRenderer = null;
  }

  /** `plugins` (or the defaults) with `pluginOptions` applied. Invalid options raise `sealpixel:error`. */
  private effectivePlugins(): readonly AnyPlugin[] {
    const base = this.plugins ?? defaultPlugins;
    if (!this.pluginOptions) return base;
    try {
      return configurePlugins(base, this.pluginOptions);
    } catch (error) {
      this.dispatchEvent(
        new CustomEvent('sealpixel:error', { detail: error, bubbles: true, composed: true }),
      );
      return base;
    }
  }

  /** The live session, created on first connection when none was passed. */
  getSession(): EditorSession {
    if (!this.ctl.session) this.ensureSession();
    return this.ctl.session as EditorSession;
  }
  getEditLog() {
    return this.getSession().getEditLog();
  }
  setEditLog(saved: unknown, index?: number) {
    this.getSession().setEditLog(saved, index);
  }
  undo() {
    this.getSession().undo();
  }
  redo() {
    this.getSession().redo();
  }
  timeTravel(index: number) {
    this.getSession().timeTravel(index);
  }
  async export(output: OutputOptions = this.output, options: { embedEditLog?: boolean } = {}) {
    return this.getSession().export({ output, ...options });
  }
  async download(
    options: { output?: OutputOptions; filename?: string; embedEditLog?: boolean } = {},
  ) {
    return this.getSession().download({ output: this.output, ...options });
  }

  private ensureSession(): void {
    if (this.ctl.session) return;
    if (this.session) {
      this.ctl.session = this.session;
      return;
    }
    const plugins = this.effectivePlugins();
    const renderer = this.renderer ?? SealpixelEditor.defaultRendererFactory?.(plugins) ?? null;
    this.sessionRenderer = renderer;
    const assets =
      this.assets ?? createAssetResolver({ assets: plugins.flatMap((p) => p.assets ?? []) });
    this.sessionAssets = this.assets;
    this.sessionLimits = this.limits;
    const session = createEditorSession({
      plugins,
      assets,
      ...(renderer ? { renderer } : {}),
      ...(this.limits ? { limits: this.limits } : {}),
    });
    this.ownsSession = true;
    this.ctl.session = session;
    this.dispatchEvent(new CustomEvent('sealpixel:ready', { bubbles: true, composed: true }));
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // React and Svelte set properties after they insert the element, in the
    // same task. The first session therefore waits for the first update, which
    // Lit runs in a microtask after the connection. A session built here would
    // use the default plugins, and a later `plugins` would replace it.
    if (this.hasUpdated) this.ensureSession();
    // Out of the document long enough to lose the session: the source comes
    // back with the edit log it had when it left.
    if (this.released) {
      const restore = this.detachedLog ?? undefined;
      this.released = false;
      this.detachedLog = null;
      if (this.loadedSrc) void this.loadSource(this.loadedSrc, restore);
    }
    this.resizeObserver = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? this.clientWidth;
      this._wide = width >= 768;
    });
    this.resizeObserver.observe(this);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.resizeObserver?.disconnect();
    // A move in the DOM (an append into another parent, a portal, a keyed
    // reorder) disconnects and connects again in the same task. Disposing here
    // would throw the image and its history away on every move, so the
    // session goes only if the element is still out after the task.
    if (this.ownsSession) {
      queueMicrotask(() => {
        if (!this.isConnected) this.releaseSession();
      });
    }
  }

  /** Disposes the owned session and keeps its edit log for a later connection. */
  private releaseSession(): void {
    const session = this.ctl.session;
    if (!this.ownsSession || !session) return;
    this.released = true;
    this.detachedLog = session.getState().status === 'ready' ? session.getEditLog() : null;
    session.dispose();
    this.disposeOwnedRenderer();
    this.ctl.session = null;
    this.ownsSession = false;
    this.lastEmittedVersion = -1;
    this.lastSource = null;
    // The tools activate again on the session that replaces this one.
    this.previousTool = null;
  }

  override willUpdate(changed: Map<string, unknown>): void {
    if (changed.has('activeTool')) {
      const before = changed.get('activeTool') as string | null | undefined;
      if (before) this.lastToolId = before;
    }
    if (changed.has('locale') || changed.has('dictionary')) {
      // A dictionary changes the strings it names; every other string stays
      // in the shipped locale.
      this.i18n = createI18n(this.locale, {
        ...resolveLocale(this.locale),
        ...(this.dictionary ?? {}),
      });
    }
    if (changed.has('session') && this.session && this.session !== this.ctl.session) {
      if (this.ownsSession) {
        this.ctl.session?.dispose();
        this.disposeOwnedRenderer();
      }
      this.ownsSession = false;
      this.ctl.session = this.session;
      // The active tool activates again on the new session.
      this.previousTool = null;
    }
    // The first update creates the session with the properties set so far.
    if (!this.hasUpdated && this.isConnected) this.ensureSession();
    // A new plugin list or renderer needs a new session; reload the current source into it.
    if (
      (changed.has('plugins') ||
        changed.has('pluginOptions') ||
        changed.has('renderer') ||
        changed.has('assets') ||
        changed.has('limits')) &&
      this.ownsSession &&
      !this.sessionMatchesProps()
    ) {
      this.ctl.session?.dispose();
      this.disposeOwnedRenderer();
      this.ctl.session = null;
      this.ownsSession = false;
      this.toolLoads.clear();
      this._pluginTools = {};
      this.lastEmittedVersion = -1;
      this.lastSource = null;
      // The active tool activates again on the new session.
      this.previousTool = null;
      this.ensureSession();
      if (this.loadedSrc) void this.loadSource(this.loadedSrc);
    }
    if (changed.has('src') && this.src && this.src !== this.loadedSrc) {
      this.loadedSrc = this.src;
      void this.loadSource(this.src);
    }
    if (changed.has('editLog') && this.editLog != null) this.applyControlled();
    // Before the render, so the render already knows whether the view is held.
    // The first activation needs the stage and comes after the first render.
    if (this.stage) this.syncActiveTool();
    this.releaseHeldView();
  }

  /** Ends the hold when the new preview is there, or when none comes. */
  private releaseHeldView(now = false): void {
    const held = this.heldView;
    const state = this.ctl.state;
    if (!held) return;
    if (!now && state?.status === 'ready' && state.previewPending && state.preview === held.preview)
      return;
    this.heldView = null;
    const stage = this.stage;
    if (stage && held.clip !== undefined) stage.clip = held.clip;
  }

  override updated(): void {
    const state = this.ctl.state;
    const session = this.ctl.session;
    if (!state || !session) return;
    if (state.version !== this.lastEmittedVersion && state.status === 'ready') {
      this.lastEmittedVersion = state.version;
      const detail = session.getEditLog();
      this.lastAppliedControlled = canonicalJson(detail);
      this.dispatchEvent(
        new CustomEvent('sealpixel:change', { detail, bubbles: true, composed: true }),
      );
    }
    if (state.error && state.error !== this.lastError) {
      this.lastError = state.error;
      this.dispatchEvent(
        new CustomEvent('sealpixel:error', { detail: state.error, bubbles: true, composed: true }),
      );
    }
    this.syncActiveTool();
    this.syncSource(state);
    const panel = this.renderRoot.querySelector('.panel') as HTMLElement | null;
    if (panel) syncPanelFill(panel);
  }
  private lastError: unknown = null;

  /** Tells every tool, active or not, that a new source has loaded. Once per source. */
  private syncSource(state: SessionState): void {
    if (state.status !== 'ready' || !state.source || state.source === this.lastSource) return;
    this.lastSource = state.source;
    const ctx = this.toolContext(state);
    for (const tool of this.currentTools()) tool.onSource?.(ctx);
  }

  private async loadSource(src: EditorSource, restore?: unknown): Promise<void> {
    const session = this.getSession();
    try {
      // `null` is "no saved log", the same as `undefined`: framework props
      // commonly type an absent log as null.
      const saved = this.editLog ?? restore ?? this.defaultEditLog ?? undefined;
      const bytes = src instanceof Uint8Array ? src : src;
      const descriptor = await session.load(bytes, saved === undefined ? {} : { editLog: saved });
      // Option defaults become real ops in an otherwise empty log.
      if (saved === undefined && session.getState().history.log.ops.length === 0) {
        for (const op of session.registry.initialOps(descriptor)) {
          session.dispatch({
            ...op,
            id: `init-${Math.random().toString(36).slice(2, 8)}`,
          } as Parameters<typeof session.dispatch>[0]);
        }
      }
      this.dispatchEvent(
        new CustomEvent('sealpixel:load', { detail: descriptor, bubbles: true, composed: true }),
      );
      if (!this.activeTool) {
        const first = this.currentTools()[0];
        if (first) this.activeTool = first.id;
      }
    } catch (error) {
      // A newer `src` replaced this load. That load reports its own outcome.
      if ((error as Error | null)?.name === 'ABORTED') return;
      this.dispatchEvent(
        new CustomEvent('sealpixel:error', { detail: error, bubbles: true, composed: true }),
      );
    }
  }

  private applyControlled(): void {
    const session = this.ctl.session;
    if (!session || session.getState().status !== 'ready' || this.editLog == null) return;
    const wanted = this.editLog as { log?: unknown; index?: number };
    const key = canonicalJson(wanted);
    if (key === this.lastAppliedControlled) return;
    try {
      session.setEditLog(wanted, wanted.index);
      this.lastAppliedControlled = key;
    } catch (error) {
      this.dispatchEvent(
        new CustomEvent('sealpixel:error', { detail: error, bubbles: true, composed: true }),
      );
    }
  }

  /** Whether the owned session was built from the current `plugins`, `renderer`, `assets` and `limits`. */
  private sessionMatchesProps(): boolean {
    const session = this.ctl.session;
    if (!session) return false;
    if (this.renderer && this.renderer !== this.sessionRenderer) return false;
    if (this.assets && this.assets !== this.sessionAssets) return false;
    if (canonicalJson(this.limits ?? null) !== canonicalJson(this.sessionLimits ?? null))
      return false;
    // Compare id, version and resolved options (options JSON may contain commas, so no string splitting).
    const key = (plugins: readonly AnyPlugin[]) =>
      canonicalJson(
        [...plugins]
          .sort((a, b) => a.id.localeCompare(b.id))
          .map((p) => [p.id, p.version, p.options ?? null]),
      );
    return key(this.effectivePlugins()) === key(session.registry.plugins);
  }
  private sessionRenderer: Renderer | null = null;
  private sessionAssets: AssetResolver | null = null;
  private sessionLimits: SessionOptions['limits'] | null = null;

  private currentTools(): UiTool[] {
    const plugins = this.effectivePlugins();
    this.loadPluginTools(plugins);
    return toolsFor(plugins, { ...this._pluginTools, ...(this.tools ?? {}) });
  }

  /** Plugins may ship their own tool; load each once and re-render when it arrives. */
  private loadPluginTools(plugins: readonly AnyPlugin[]): void {
    for (const plugin of plugins) {
      if (!plugin.tool || this.toolLoads.has(plugin.id)) continue;
      this.toolLoads.add(plugin.id);
      plugin
        .tool()
        .then((tool) => {
          this._pluginTools = { ...this._pluginTools, [plugin.id]: tool as unknown as UiTool };
        })
        .catch((error) => {
          this.dispatchEvent(
            new CustomEvent('sealpixel:error', { detail: error, bubbles: true, composed: true }),
          );
        });
    }
  }

  private get stage(): SealpixelStage | null {
    return this.renderRoot.querySelector('sealpixel-stage');
  }

  private toolContext(state: SessionState): UiToolContext {
    const session = this.getSession();
    const stage = this.stage;
    // The tools are shared objects; their transient state is kept per editor.
    return bindToolContext(this, {
      session,
      state,
      document: state.document,
      dispatch: (op) => {
        try {
          session.dispatch(op);
        } catch (error) {
          // A tool asked for something the options forbid: tell the user, keep the log intact.
          if (error instanceof SealpixelError && error.name === 'OPTION_VIOLATION') {
            this._toast = { text: error.message, hash: '' };
            this.announce(error.message);
            return;
          }
          throw error;
        }
      },
      t: this.i18n.t,
      stage: {
        width: state.preview?.image.width ?? 0,
        height: state.preview?.image.height ?? 0,
        zoom: stage?.zoom ?? 1,
        geometry: state.preview?.geometry ?? null,
        toImage: (x, y) => stage?.toImage(x, y) ?? { x: 0, y: 0 },
        // Read on use: the stage gets a new preview after this context is built.
        get axis() {
          return stage?.turn?.axis ?? 0;
        },
        vector: (dx, dy) => screenVector(stage?.turn ?? null, dx, dy),
      },
      hint: (hint) => {
        this.hint = hint;
        const s = this.stage;
        if (s) {
          s.hintFilter = hint?.filter ?? '';
          s.hintTransform = hint?.transform ?? '';
          s.hintRotate = hint?.rotate ?? 0;
          s.hintPivot = hint?.pivot ?? null;
        }
      },
      refresh: () => this.requestUpdate(),
      animateNextView: () => this.stage?.glideNextView(),
      clipPreview: (clip) => {
        // A held view keeps its clip. The new one comes with the new preview.
        if (this.heldView) {
          this.heldView.clip = clip ?? '';
          return;
        }
        const s = this.stage;
        if (s) s.clip = clip ?? '';
      },
      layout: this._wide ? 'wide' : 'narrow',
      options: <T>(pluginId: string) =>
        session.registry.byId.get(pluginId)?.options as T | undefined,
      leave: () => {
        const others = this.currentTools().filter((t) => t.id !== this.activeTool);
        const next = others.find((t) => t.id === this.lastToolId) ?? others[0];
        if (next) this.activeTool = next.id;
      },
    });
  }

  private syncActiveTool(): void {
    const state = this.ctl.state;
    if (!state || state.status !== 'ready') return;
    const tool = this.currentTools().find((t) => t.id === this.activeTool) ?? null;
    if (tool === this.previousTool) return;
    const ctx = this.toolContext(state);
    const switched = this.previousTool !== null;
    const session = this.getSession();
    const shown = session.getPreviewTransform();
    // From here on, the clip that a tool sets waits for the new preview.
    if (switched) this.heldView = { preview: state.preview, overlay: this.lastOverlay };
    this.previousTool?.deactivate?.(ctx);
    tool?.activate?.(ctx);
    this.previousTool = tool;
    if (!switched) return;
    // The hold ends at once when the view stays: the two tools set the same
    // preview transform, or no new preview comes.
    const now = session.getState();
    const comes = now.version !== state.version && now.previewPending;
    if (!comes || session.getPreviewTransform() === shown) {
      this.releaseHeldView(true);
      return;
    }
    // A held overlay takes no pointer and no key: the focus leaves a handle
    // of the tool that the user left.
    const focused = this.stage?.shadowRoot?.activeElement;
    if (focused?.closest('svg.overlay')) this.focus({ preventScroll: true });
  }

  private async onExport(): Promise<void> {
    const session = this.getSession();
    this._busy = true;
    try {
      const result: ExportResult = await session.export({ output: this.output });
      this.dispatchEvent(
        new CustomEvent('sealpixel:process', { detail: result, bubbles: true, composed: true }),
      );
      this.toast('toast.exported', result);
    } catch (error) {
      this.dispatchEvent(
        new CustomEvent('sealpixel:error', { detail: error, bubbles: true, composed: true }),
      );
    } finally {
      this._busy = false;
    }
  }

  private async onDownload(): Promise<void> {
    const session = this.getSession();
    this._busy = true;
    try {
      const { result } = await session.download({ output: this.output });
      this.dispatchEvent(
        new CustomEvent('sealpixel:process', { detail: result, bubbles: true, composed: true }),
      );
      this.toast('toast.downloaded', result);
    } catch (error) {
      this.dispatchEvent(
        new CustomEvent('sealpixel:error', { detail: error, bubbles: true, composed: true }),
      );
    } finally {
      this._busy = false;
    }
  }

  private announce(text: string): void {
    const live = this.renderRoot.querySelector('#live');
    if (live) live.textContent = text;
  }

  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  /** Brief confirmation over the stage: format, size and hash of the result. */
  private toast(
    key: 'toast.exported' | 'toast.downloaded',
    result: Pick<ExportResult, 'mimeType' | 'width' | 'height' | 'hash' | 'bytes'>,
  ): void {
    const format = result.mimeType.replace('image/', '').toUpperCase();
    const size = formatBytes(result.bytes.byteLength);
    const text = this.i18n.t(key, { format, width: result.width, height: result.height, size });
    this._toast = { text, hash: result.hash.slice(0, 12) };
    this.announce(text);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this._toast = null;
      this.toastTimer = null;
    }, 5000);
  }

  private onFiles(files: FileList | null): void {
    const file = files?.[0];
    if (file) this.src = file;
  }

  override render() {
    const state = this.ctl.state;
    const tools = this.currentTools();
    const tool = tools.find((t) => t.id === this.activeTool) ?? null;
    const ready = state?.status === 'ready';
    const ctx = state && ready ? this.toolContext(state) : null;
    const badges: Record<string, number> = {};
    if (ctx) {
      for (const t of tools) {
        const n = t.badge?.(ctx);
        if (n) badges[t.id] = n;
      }
    }
    const wide = this._wide;
    const overlay = this.heldView
      ? this.heldView.overlay
      : ctx && tool?.overlay
        ? tool.overlay(ctx)
        : null;
    if (!this.heldView) this.lastOverlay = overlay;
    return html`
      <div class="root" part="root">
        <sealpixel-nav
          part="nav"
          exportparts="undo, redo, history, export, download, dimensions, button"
          .state=${state}
          .t=${this.i18n.t}
          .busy=${this._busy}
          .canExport=${state?.resident ?? false}
          .showExport=${this.showExport === 'always' || (this.showExport === 'auto' && this._processListeners > 0)}
          .showDownload=${this.showDownload !== 'never'}
          .showHistory=${this.showHistory}
          .downloadLabel=${this.downloadLabel}
          @nav-undo=${() => this.getSession().undo()}
          @nav-redo=${() => this.getSession().redo()}
          @nav-time-travel=${(e: CustomEvent<number>) => this.getSession().timeTravel(e.detail)}
          @nav-export=${() => this.onExport()}
          @nav-download=${() => this.onDownload()}
        ></sealpixel-nav>
        ${
          ready
            ? html`<sealpixel-stage
              part="stage"
              exportparts="viewport, canvas, overlay, status"
              .preview=${state?.preview ?? null}
              .t=${this.i18n.t}
              .pending=${state?.previewPending ?? false}
              .overlay=${overlay}
              .overlayInert=${this.heldView !== null}
              @stage-view=${() => this.requestUpdate()}
            ></sealpixel-stage>`
            : renderEmpty({
                state,
                t: this.i18n.t,
                dragover: this._dragover,
                setDragover: (dragover) => {
                  this._dragover = dragover;
                },
                onFiles: (files) => this.onFiles(files),
              })
        }
        <div class="panel" part="panel">${ctx && tool ? tool.panel(ctx) : nothing}</div>
        <sealpixel-toolbar
          part="toolbar"
          exportparts="tool, badge"
          .tools=${tools}
          .badges=${badges}
          .active=${this.activeTool}
          .t=${this.i18n.t}
          .orientation=${wide ? 'vertical' : 'horizontal'}
          @tool-select=${(e: CustomEvent<string>) => {
            this.activeTool = e.detail;
          }}
        ></sealpixel-toolbar>
        ${state?.error ? html`<div class="error" role="alert">${this.i18n.t('editor.error', { message: state.error.message })}</div>` : nothing}
        ${renderToast(this._toast, () => {
          this._toast = null;
        })}
        <span id="live" class="visually-hidden" role="status" aria-live="polite"></span>
      </div>
    `;
  }
}
