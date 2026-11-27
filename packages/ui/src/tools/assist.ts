import { type EditLog, type Rect, SealpixelError } from '@sealpixel/core';
import {
  ASSIST_DEFAULT_OPTIONS,
  type AssistOptions,
  type Detection,
  type Detector,
  filterDetections,
  padPolygon,
  padRect,
  polygonBounds,
  REDACT_DEFAULT_OPTIONS,
  type RedactOptions,
  toRedactAdd,
  usablePolygon,
} from '@sealpixel/plugins';
import { html, nothing, svg } from 'lit';
import { icons } from '../icons.js';
import type { UiTool, UiToolContext } from '../tool.js';
import { type CropLike, cropClipPath } from './crop-mask.js';
import { opId } from './finetune.js';
import { CHECK_PATH, CROSS_PATH, handleRow } from './handles.js';

/**
 * The assist tool: runs a host-supplied detector on the unedited working copy, shows
 * the proposals as pending boxes, and turns an accepted one into an ordinary
 * `redact.add`. The proposals live in the controller, never in the edit log —
 * the log holds decisions, not guesses.
 *
 * The button appears only when a host registers `assistPlugin` and installs
 * the tool:
 *
 *   editor.plugins = [...defaultPlugins, assistPlugin];
 *   editor.tools = { assist: createAssistTool(detector) };
 */

export type Decision = 'proposed' | 'accepted' | 'rejected';

export interface Suggestion {
  key: number;
  rect: Rect;
  score: number;
  label: string;
  /** A usable outline from the detector, moved together with `rect`. */
  polygon: [number, number][] | null;
  reason: string | null;
  decision: Decision;
}

export type Status = 'idle' | 'loading' | 'detecting' | 'done' | 'error';

export interface AssistState {
  /** Identifies the source the suggestions belong to. */
  sourceKey: string | null;
  status: Status;
  items: Suggestion[];
  error: string | null;
  /** Why the last accept dispatched nothing, for example a redact option that refuses it. */
  notice: string | null;
}

export type Action =
  | { type: 'source'; key: string }
  | { type: 'start' }
  | { type: 'detecting' }
  | { type: 'results'; detections: Detection[] }
  | { type: 'fail'; message: string }
  | { type: 'cancel' }
  | { type: 'refuse'; message: string }
  | { type: 'accept'; key: number }
  | { type: 'reject'; key: number }
  | { type: 'acceptAll' }
  | { type: 'rejectAll' }
  | { type: 'move'; key: number; rect: Rect };

export const initialState: AssistState = {
  sourceKey: null,
  status: 'idle',
  items: [],
  error: null,
  notice: null,
};

let nextKey = 1;

/** Pure: the whole suggestion lifecycle, testable without a browser. */
export function reduce(state: AssistState, action: Action): AssistState {
  switch (action.type) {
    case 'source':
      return state.sourceKey === action.key
        ? state
        : { sourceKey: action.key, status: 'idle', items: [], error: null, notice: null };
    case 'start':
      return { ...state, status: 'loading', error: null, notice: null };
    case 'detecting':
      return { ...state, status: 'detecting' };
    case 'results':
      return {
        ...state,
        status: 'done',
        items: action.detections.map((d) => {
          const polygon = usablePolygon(d);
          return {
            key: nextKey++,
            // The box of a usable polygon, so that a move keeps the polygon inside the image.
            rect: polygon ? polygonBounds(polygon) : d.rect,
            score: d.score,
            label: d.label,
            polygon,
            reason: typeof d.reason === 'string' && d.reason !== '' ? d.reason : null,
            decision: 'proposed' as const,
          };
        }),
      };
    case 'fail':
      return { ...state, status: 'error', error: action.message };
    case 'cancel':
      // A stopped detection leaves the last results, or nothing, so a later activation runs again.
      return state.status === 'loading' || state.status === 'detecting'
        ? { ...state, status: state.items.length > 0 ? 'done' : 'idle' }
        : state;
    case 'refuse':
      return { ...state, notice: action.message };
    case 'accept':
    case 'reject': {
      const decision: Decision = action.type === 'accept' ? 'accepted' : 'rejected';
      return {
        ...state,
        notice: null,
        items: state.items.map((s) => (s.key === action.key ? { ...s, decision } : s)),
      };
    }
    case 'acceptAll':
    case 'rejectAll': {
      const decision: Decision = action.type === 'acceptAll' ? 'accepted' : 'rejected';
      return {
        ...state,
        notice: null,
        items: state.items.map((s) => (s.decision === 'proposed' ? { ...s, decision } : s)),
      };
    }
    case 'move':
      return {
        ...state,
        items: state.items.map((s) => {
          if (s.key !== action.key) return s;
          const dx = action.rect.x - s.rect.x;
          const dy = action.rect.y - s.rect.y;
          // The rect is the polygon's box and stays in the image, so no point leaves it.
          const polygon = s.polygon?.map((p): [number, number] => [p[0] + dx, p[1] + dy]) ?? null;
          return { ...s, rect: action.rect, polygon };
        }),
      };
  }
}

export const proposed = (state: AssistState): Suggestion[] =>
  state.items.filter((s) => s.decision === 'proposed');

/** Thrown into the detection when `timeoutMs` passes; its message is the panel's text. */
export class AssistTimeout extends Error {
  override readonly name = 'ASSIST_TIMEOUT';
}

/**
 * Everything the tool does that is not rendering. The UI tool is a thin skin
 * over this, and tests drive it directly.
 */
export interface AssistController {
  state(): AssistState;
  /** Forgets the suggestions when the source changed under the tool. */
  syncSource(ctx: UiToolContext): void;
  /**
   * Renders the unedited working copy, runs the detector, keeps what passes the
   * options, and accepts on its own what `acceptAbove` allows.
   */
  run(ctx: UiToolContext): Promise<void>;
  /**
   * Dispatches one `redact.add` for the suggestion and marks it accepted. When
   * the redact options refuse the operation, the suggestion stays proposed and
   * the state carries the reason as `notice`.
   */
  accept(key: number, ctx: UiToolContext): void;
  reject(key: number, ctx: UiToolContext): void;
  acceptAll(ctx: UiToolContext): void;
  rejectAll(ctx: UiToolContext): void;
  move(key: number, rect: Rect, ctx: UiToolContext): void;
  /** Stops a detection in flight and leaves the status as it was before the detection. */
  abort(): void;
  options(ctx: UiToolContext): AssistOptions;
}

export function createAssistController(detector: Detector): AssistController {
  let state = initialState;
  let controller: AbortController | null = null;

  const set = (action: Action, ctx: UiToolContext) => {
    state = reduce(state, action);
    ctx.refresh();
  };
  const options = (ctx: UiToolContext): AssistOptions =>
    ctx.options<AssistOptions>('assist') ?? ASSIST_DEFAULT_OPTIONS;
  const abort = () => {
    if (!controller) return;
    controller.abort();
    controller = null;
    // The aborted run returns silently, so the status is reset here and not in its catch.
    state = reduce(state, { type: 'cancel' });
  };

  const accept = (key: number, ctx: UiToolContext) => {
    const item = state.items.find((s) => s.key === key && s.decision === 'proposed');
    if (!item) return;
    const opts = options(ctx);
    const redact = ctx.options<RedactOptions>('redact') ?? REDACT_DEFAULT_OPTIONS;
    // A polygon becomes a path region only when the redact options allow paths.
    const grown =
      item.polygon && redact.shapes.includes('path')
        ? padPolygon(item.polygon, opts.padding)
        : null;
    const op = grown
      ? toRedactAdd({ kind: 'path', points: grown }, redact, opId(), opts)
      : toRedactAdd(padRect(item.rect, opts.padding), redact, opId(), opts);
    // Checked before the dispatch: the editor's dispatch reports a violation as a
    // toast and returns, and the suggestion must not count as accepted then.
    const source = ctx.state.source;
    const violation = source
      ? ctx.session.registry.validateOperation(op, ctx.session.getDocument(), source)
      : null;
    if (violation) {
      set({ type: 'refuse', message: violation }, ctx);
      return;
    }
    try {
      ctx.dispatch(op);
    } catch (error) {
      if (!(error instanceof SealpixelError && error.name === 'OPTION_VIOLATION')) throw error;
      set({ type: 'refuse', message: error.message }, ctx);
      return;
    }
    set({ type: 'accept', key }, ctx);
  };

  return {
    state: () => state,
    options,
    abort,
    syncSource: (ctx) => {
      const source = ctx.state.source;
      const key = source ? (source.hash ?? source.id) : null;
      if (key && key !== state.sourceKey) {
        abort();
        state = reduce(state, { type: 'source', key });
      }
    },
    run: async (ctx) => {
      abort();
      const own = new AbortController();
      controller = own;
      const opts = options(ctx);
      const timer = setTimeout(
        () => own.abort(new AssistTimeout(ctx.t('assist.timeout'))),
        opts.timeoutMs,
      );
      set({ type: 'start' }, ctx);
      try {
        // The unedited, uncropped working copy: what the redact regions are measured against.
        const image = await ctx.session.renderDetached((log) => ({ ...log, ops: [] }), {
          signal: own.signal,
        });
        own.signal.throwIfAborted();
        set({ type: 'detecting' }, ctx);
        // Raced against the signal: a detector that ignores it cannot outlast the timeout.
        const found = await raceAbort(
          detector.detect(image, { signal: own.signal, options: opts }),
          own.signal,
        );
        own.signal.throwIfAborted();
        set({ type: 'results', detections: filterDetections(found, opts) }, ctx);
        if (opts.acceptAbove !== null) {
          const threshold = opts.acceptAbove;
          for (const item of proposed(state)) if (item.score >= threshold) accept(item.key, ctx);
        }
      } catch (error) {
        // A timeout is our own abort and gets reported; any other abort is silent.
        if (own.signal.aborted && !(own.signal.reason instanceof AssistTimeout)) return;
        const reason = own.signal.reason instanceof AssistTimeout ? own.signal.reason : error;
        set({ type: 'fail', message: (reason as Error).message }, ctx);
      } finally {
        clearTimeout(timer);
        if (controller === own) controller = null;
      }
    },
    accept,
    reject: (key, ctx) => set({ type: 'reject', key }, ctx),
    acceptAll: (ctx) => {
      for (const item of proposed(state)) accept(item.key, ctx);
    },
    rejectAll: (ctx) => set({ type: 'rejectAll' }, ctx),
    move: (key, rect, ctx) => set({ type: 'move', key, rect }, ctx),
  };
}

/** Settles with `promise`, or rejects with the signal's reason as soon as it aborts. */
function raceAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

/** Redact coordinates live in image space: show the image before crop and resize. */
function beforeCrop(log: EditLog): EditLog {
  return {
    ...log,
    ops: [
      ...log.ops,
      { type: 'crop.reset', id: '__sealpixel_preview_crop__' },
      { type: 'resize.clear', id: '__sealpixel_preview_resize__' },
    ],
  };
}

function clipToCrop(ctx: UiToolContext): void {
  const crop = (ctx.session.getDocument() as unknown as { crop?: CropLike }).crop;
  const preview = ctx.state.preview;
  ctx.clipPreview(preview ? cropClipPath(crop, preview.image.width, preview.image.height) : null);
}

export function createAssistTool(detector: Detector): UiTool {
  const c = createAssistController(detector);
  let drag: { key: number; rect: Rect } | null = null;
  const busy = () => {
    const s = c.state().status;
    return s === 'loading' || s === 'detecting';
  };

  return {
    id: 'assist',
    icon: icons.assist,
    label: 'tool.assist',

    onSource: (ctx) => {
      c.syncSource(ctx);
      if (c.options(ctx).run === 'load' && c.state().status === 'idle') void c.run(ctx);
    },

    badge: (ctx) => {
      if (!c.options(ctx).badge || busy()) return null;
      const n = proposed(c.state()).length;
      return n > 0 ? n : null;
    },

    activate: (ctx) => {
      c.syncSource(ctx);
      clipToCrop(ctx);
      ctx.session.setPreviewTransform(beforeCrop);
      if (c.options(ctx).run === 'select' && c.state().status === 'idle') void c.run(ctx);
    },

    deactivate: (ctx) => {
      c.abort();
      drag = null;
      ctx.clipPreview(null);
      ctx.session.setPreviewTransform(null);
    },

    panel: (ctx) => {
      c.syncSource(ctx);
      clipToCrop(ctx);
      if (!ctx.session.registry.byId.has('redact')) {
        return html`<p class="status" role="status">${ctx.t('assist.needsRedact')}</p>`;
      }
      const opts = c.options(ctx);
      const state = c.state();
      const open = proposed(state);
      const text = state.notice
        ? ctx.t('assist.refused', { message: state.notice })
        : state.status === 'loading'
          ? ctx.t('assist.loading')
          : state.status === 'detecting'
            ? ctx.t('assist.detecting')
            : state.status === 'error'
              ? ctx.t('assist.error', { message: state.error ?? '' })
              : state.status === 'done'
                ? open.length > 0
                  ? ctx.t('assist.found', { count: open.length })
                  : ctx.t('assist.none')
                : '';
      return html`
        <div class="row" role="group" aria-label=${ctx.t('tool.assist')}>
          <div class="group">
            <sealpixel-button data-action="detect" ?disabled=${busy()} @click=${() => void c.run(ctx)}>${ctx.t('assist.detect')}</sealpixel-button>
            ${
              opts.bulk && open.length > 0
                ? html`<sealpixel-button data-action="accept-all" variant="primary" @click=${() => c.acceptAll(ctx)}>${ctx.t('assist.acceptAll')}</sealpixel-button>
                  <sealpixel-button data-action="reject-all" @click=${() => c.rejectAll(ctx)}>${ctx.t('assist.rejectAll')}</sealpixel-button>`
                : nothing
            }
          </div>
        </div>
        <p class="status" role="status" data-status=${state.status}>${text}</p>
      `;
    },

    overlay: (ctx) => {
      const { width: W, height: H, zoom } = ctx.stage;
      if (!W || !H) return svg``;
      const opts = c.options(ctx);
      const sw = 1.5 / zoom;
      const toN = (e: PointerEvent): [number, number] => {
        const p = ctx.stage.toImage(e.clientX, e.clientY);
        return [clamp01(p.x / W), clamp01(p.y / H)];
      };
      const shape = (item: Suggestion) => {
        const rect = drag?.key === item.key ? drag.rect : item.rect;
        // Press and move adjusts the proposal before accepting it.
        const down = (e: PointerEvent) => {
          e.stopPropagation();
          e.preventDefault();
          if (!opts.adjust) return;
          const start = toN(e);
          drag = { key: item.key, rect: item.rect };
          const move = (ev: PointerEvent) => {
            if (!drag) return;
            const q = toN(ev);
            drag.rect = translate(item.rect, q[0] - start[0], q[1] - start[1]);
            ctx.refresh();
          };
          const up = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            window.removeEventListener('pointercancel', up);
            const d = drag;
            drag = null;
            if (d) c.move(item.key, d.rect, ctx);
            else ctx.refresh();
          };
          window.addEventListener('pointermove', move);
          window.addEventListener('pointerup', up);
          window.addEventListener('pointercancel', up);
        };
        const px = { x: rect.x * W, y: rect.y * H, width: rect.width * W, height: rect.height * H };
        const dx = rect.x - item.rect.x;
        const dy = rect.y - item.rect.y;
        const title = item.reason ? `${item.label}: ${item.reason}` : item.label;
        const dash = `${6 / zoom} ${4 / zoom}`;
        return svg`
          ${
            item.polygon
              ? svg`<polygon data-interactive data-suggestion=${item.key} data-shape="polygon"
                  points=${item.polygon.map((p) => `${(p[0] + dx) * W},${(p[1] + dy) * H}`).join(' ')}
                  fill="rgba(91,141,239,0.15)" stroke="var(--sealpixel-color-accent)" stroke-width=${sw}
                  stroke-dasharray=${dash} style=${opts.adjust ? 'cursor:move' : ''} @pointerdown=${down}><title>${title}</title></polygon>`
              : svg`<rect data-interactive data-suggestion=${item.key} x=${px.x} y=${px.y} width=${px.width} height=${px.height}
                  fill="rgba(91,141,239,0.15)" stroke="var(--sealpixel-color-accent)" stroke-width=${sw}
                  stroke-dasharray=${dash} style=${opts.adjust ? 'cursor:move' : ''} @pointerdown=${down}><title>${title}</title></rect>`
          }
          ${
            opts.showScore
              ? svg`<text x=${px.x + 4 / zoom} y=${px.y + px.height - 4 / zoom} font-size=${11 / zoom}
                  fill="var(--sealpixel-color-accent)" style="pointer-events:none;font-family:ui-monospace,monospace">${item.score.toFixed(2)}</text>`
              : nothing
          }
          ${handleRow(px, ctx.stage, [
            {
              path: CHECK_PATH,
              label: `${ctx.t('assist.accept')}: ${title}`,
              color: 'var(--sealpixel-color-accent)',
              action: 'accept',
              onActivate: () => c.accept(item.key, ctx),
            },
            {
              path: CROSS_PATH,
              label: `${ctx.t('assist.reject')}: ${title}`,
              color: 'var(--sealpixel-color-danger)',
              action: 'reject',
              onActivate: () => c.reject(item.key, ctx),
            },
          ])}
        `;
      };
      return svg`${proposed(c.state()).map(shape)}`;
    },
  };
}

function translate(rect: Rect, dx: number, dy: number): Rect {
  return {
    ...rect,
    x: clamp(rect.x + dx, 0, 1 - rect.width),
    y: clamp(rect.y + dy, 0, 1 - rect.height),
  };
}
function clamp01(v: number): number {
  return clamp(v, 0, 1);
}
function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
