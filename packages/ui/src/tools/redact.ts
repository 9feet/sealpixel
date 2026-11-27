import type { EditLog, Rect } from '@sealpixel/core';
import { REDACT_DEFAULT_OPTIONS, type RedactMode, type RedactOptions } from '@sealpixel/plugins';
import { html, nothing, svg } from 'lit';
import { icons } from '../icons.js';
import type { UiTool, UiToolContext } from '../tool.js';
import { type CropLike, cropBox, cropClipPath } from './crop-mask.js';
import { deleteHandle, pointsBox, toPx } from './delete-handle.js';
import { opId } from './finetune.js';
import { toolState } from './instance-state.js';
import {
  announce,
  elementKeys,
  focusEditor,
  focusWhen,
  type KeptAngle,
  newShapeBox,
  octagonIn,
  sliderAngle,
  sliderKeys,
  viewOf,
} from './keys.js';
import {
  corners,
  describe,
  type Frame,
  type Region,
  type ResizeHandle,
  resize,
  slide,
  snapAngle,
  transformRegion,
} from './region-transform.js';

interface Redaction {
  id: string;
  region: Region;
  mode: RedactMode;
  amount: number;
  feather?: number | undefined;
}
interface RedactDoc {
  regions: Redaction[];
}

/**
 * The mode a new region gets: the user's pick while the options still offer
 * it, otherwise `defaultMode`.
 */
export function newRegionMode(options: RedactOptions, picked: RedactMode | null): RedactMode {
  return picked !== null && options.modes.includes(picked) ? picked : options.defaultMode;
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

/** Transient tool state, one per editor: draw mode, defaults for new regions, in-progress shape. */
interface RedactState {
  shape: RedactOptions['shapes'][number];
  /** The mode the user picked for new regions; null until a pick, so `defaultMode` applies. */
  mode: RedactMode | null;
  amount: number;
  /** The soft edge the user picked for new regions; null until a pick, so `defaultFeather` applies. */
  feather: number | null;
  selected: string | null;
  drawing: {
    start: [number, number];
    current: [number, number];
    points: [number, number][];
  } | null;
  /** A move in progress; `keys` when the arrow keys drive it, so a pointer drag is told apart. */
  drag: { id: string; region: Region; start: [number, number]; keys?: true } | null;
  /**
   * A handle drag on the selected region: the frame it started from and the
   * region it stands for now. `keys` when the keys on a focused handle drive
   * it; `frame` is then the frame the keys have reached.
   */
  transform: {
    id: string;
    origin: Region;
    from: Frame;
    region: Region;
    keys?: true;
    frame?: Frame;
    /** The turn slider's value during a key gesture on it. */
    degrees?: number;
  } | null;
  /** The turn slider's angle for the selected region; see `KeptAngle`. */
  angle: KeptAngle | null;
  /** The region that takes keyboard focus on the next render: just added, or next after a deletion. */
  focusPending: string | null;
}
const createRedactState = (): RedactState => ({
  shape: 'rect',
  mode: null,
  amount: 12,
  feather: null,
  selected: null,
  drawing: null,
  drag: null,
  transform: null,
  angle: null,
  focusPending: null,
});

/**
 * The soft edge a new region gets: the user's pick while the control is
 * offered, otherwise `defaultFeather`. Kept within `featherRange`.
 */
export function newRegionFeather(options: RedactOptions, picked: number | null): number {
  const r = options.featherRange;
  if (!options.feather || picked === null) return clamp(options.defaultFeather, r.min, r.max);
  // A pick made under other options lands on a step of this range, as the slider shows it.
  const stepped = r.min + Math.round((picked - r.min) / r.step) * r.step;
  return clamp(stepped, r.min, r.max);
}

/**
 * The region moved by `dx`, `dy` in unit space. A turned rect or ellipse is
 * bounded by the corners of its turned box, which needs the preview size `W`
 * by `H`: the turn applies in pixels.
 */
export function translateRegion(
  region: Region,
  dx: number,
  dy: number,
  W: number,
  H: number,
): Region {
  if (region.kind !== 'path') {
    const q = region.rect;
    if (!region.rotation) {
      return {
        ...region,
        rect: {
          ...q,
          x: clamp(q.x + dx, 0, 1 - q.width),
          y: clamp(q.y + dy, 0, 1 - q.height),
        },
      };
    }
    // The turned corners stay in the image, and the rect's own x and y stay
    // in 0..1, as the log requires: a long box turned near a quarter can
    // reach past an edge with its unturned rect while its corners are inside.
    const box = corners(describe(region, W, H)).map((p): [number, number] => [p[0] / W, p[1] / H]);
    const within = (d: number, lo: number, hi: number) =>
      lo > hi ? 0 : Math.min(hi, Math.max(lo, d));
    const xs = box.map((p) => p[0]);
    const ys = box.map((p) => p[1]);
    const mx = within(dx, Math.max(-Math.min(...xs), -q.x), Math.min(1 - Math.max(...xs), 1 - q.x));
    const my = within(dy, Math.max(-Math.min(...ys), -q.y), Math.min(1 - Math.max(...ys), 1 - q.y));
    return {
      ...region,
      rect: { ...q, x: q.x + mx, y: q.y + my },
    };
  }
  // A path moves as one body: the move stops at the edge instead of pinning
  // the points that reach it, which would change the shape.
  return { kind: 'path', points: slide(region.points, dx, dy) };
}

/**
 * Keeps the preview clipped to what the crop keeps. Called on activate and on
 * every panel render, so an undo that changes the crop is picked up too.
 */
function clipToCrop(ctx: UiToolContext): void {
  const crop = (ctx.session.getDocument() as unknown as { crop?: CropLike }).crop;
  const preview = ctx.state.preview;
  ctx.clipPreview(preview ? cropClipPath(crop, preview.image.width, preview.image.height) : null);
}

export const redactTool: UiTool = {
  id: 'redact',
  icon: icons.redact,
  label: 'tool.redact',
  activate: (ctx) => {
    clipToCrop(ctx);
    ctx.session.setPreviewTransform(beforeCrop);
  },
  deactivate: (ctx) => {
    const state = toolState(ctx, createRedactState);
    state.drawing = null;
    state.drag = null;
    state.transform = null;
    state.selected = null;
    state.focusPending = null;
    state.angle = null;
    ctx.clipPreview(null);
    ctx.session.setPreviewTransform(null);
  },
  panel: (ctx: UiToolContext) => {
    const state = toolState(ctx, createRedactState);
    clipToCrop(ctx);
    const doc = (ctx.document as unknown as { redact: RedactDoc }).redact;
    const options = ctx.options<RedactOptions>('redact') ?? REDACT_DEFAULT_OPTIONS;
    if (!options.shapes.includes(state.shape)) state.shape = options.shapes[0] ?? 'rect';
    // The amount is configuration (`defaultAmount`), not a control.
    state.amount = options.defaultAmount;
    const selected = doc.regions.find((r) => r.id === state.selected) ?? null;
    const target = selected ?? null;
    const mode = target?.mode ?? newRegionMode(options, state.mode);
    const setMode = (m: RedactMode) => {
      state.mode = m;
      if (target) ctx.dispatch({ type: 'redact.update', id: opId(), regionId: target.id, mode: m });
      else ctx.refresh();
    };
    // The soft edge follows the selected region, like the mode; without a
    // selection it is the edge the next region gets.
    const range = options.featherRange;
    const feather = target
      ? clamp(target.feather ?? 0, range.min, range.max)
      : newRegionFeather(options, state.feather);
    const setFeather = (f: number) => {
      state.feather = f;
      if (target)
        ctx.dispatch({ type: 'redact.update', id: opId(), regionId: target.id, feather: f });
      else ctx.refresh();
    };
    // The mode is a setting of the shape, so it sits above it; the shape is the
    // choice and takes the bottom row with the other tools' choosers.
    return html`
      ${
        options.modes.length > 1
          ? html`<div class="row" role="group" aria-label=${ctx.t('redact.mode')}>
        <div class="group">
        ${options.modes.map(
          (m) =>
            html`<sealpixel-button data-mode=${m} ?pressed=${mode === m} @click=${() => setMode(m)}>${ctx.t(`redact.mode.${m}`)}</sealpixel-button>`,
        )}
      </div>
      </div>`
          : nothing
      }
      ${
        options.shapes.length > 1
          ? html`<div class="row choice" role="group" aria-label=${ctx.t('redact.shape')}>
        <div class="group">
        ${options.shapes.map(
          (shape) =>
            html`<sealpixel-button data-shape=${shape} ?pressed=${state.shape === shape} @click=${() => {
              state.shape = shape;
              ctx.refresh();
            }}>${ctx.t(`redact.shape.${shape}`)}</sealpixel-button>`,
        )}
      </div>
      </div>`
          : nothing
      }
      ${
        options.feather
          ? html`<sealpixel-slider
              data-param="feather"
              .label=${ctx.t('redact.feather')}
              .value=${feather}
              .min=${range.min}
              .max=${range.max}
              .step=${range.step}
              .format=${(v: number) => `${Math.round(v)} px`}
              @commit=${(e: CustomEvent<number>) => setFeather(e.detail)}
            ></sealpixel-slider>`
          : nothing
      }
    `;
  },
  overlay: (ctx: UiToolContext) => {
    const state = toolState(ctx, createRedactState);
    const doc = (ctx.document as unknown as { redact: RedactDoc }).redact;
    const { width: W, height: H, zoom } = ctx.stage;
    if (!W || !H) return svg``;
    const sw = 1.5 / zoom;
    const toN = (e: PointerEvent): [number, number] => {
      const p = ctx.stage.toImage(e.clientX, e.clientY);
      return [clamp01(p.x / W), clamp01(p.y / H)];
    };
    const add = (region: Region) => {
      const id = opId();
      const options = ctx.options<RedactOptions>('redact') ?? REDACT_DEFAULT_OPTIONS;
      const amount = ctx.options<RedactOptions>('redact')?.defaultAmount ?? state.amount;
      const feather = newRegionFeather(options, state.feather);
      ctx.dispatch({
        type: 'redact.add',
        id,
        region,
        mode: newRegionMode(options, state.mode),
        amount,
        // A hard edge leaves the field out, so the op reads as before.
        ...(feather > 0 ? { feather } : {}),
      });
      state.selected = id;
      state.focusPending = id;
    };
    // Enter or Space on the focused image adds a region of the current shape
    // in the middle of what is in view; the arrow keys and the handles take
    // it from there.
    const addKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      if (state.drawing || state.drag || state.transform) return;
      const crop = (ctx.session.getDocument() as unknown as { crop?: CropLike }).crop;
      const box = newShapeBox(
        W,
        H,
        viewOf(e.currentTarget as Element, ctx.stage.toImage),
        cropBox(crop, W, H),
      );
      add(
        state.shape === 'path'
          ? { kind: 'path', points: octagonIn(box) }
          : { kind: state.shape, rect: box },
      );
      ctx.refresh();
    };
    const down = (e: PointerEvent) => {
      if ((e.target as Element).hasAttribute('data-region')) return;
      e.stopPropagation();
      e.preventDefault();
      const p = toN(e);
      state.drawing = { start: p, current: p, points: [p] };
      const move = (ev: PointerEvent) => {
        if (!state.drawing) return;
        const q = toN(ev);
        state.drawing.current = q;
        const last = state.drawing.points[state.drawing.points.length - 1] as [number, number];
        if (Math.hypot(q[0] - last[0], q[1] - last[1]) > 0.004) state.drawing.points.push(q);
        ctx.refresh();
      };
      const cleanup = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        window.removeEventListener('keydown', cancel);
      };
      // Escape while drawing drops the shape: nothing reaches the log.
      const cancel = (ev: KeyboardEvent) => {
        if (ev.key !== 'Escape') return;
        state.drawing = null;
        cleanup();
        ctx.refresh();
      };
      const up = () => {
        cleanup();
        const d = state.drawing;
        state.drawing = null;
        if (!d) return;
        let region: Region | null = null;
        if (state.shape === 'rect' || state.shape === 'ellipse') {
          const x = Math.min(d.start[0], d.current[0]);
          const y = Math.min(d.start[1], d.current[1]);
          const width = Math.abs(d.current[0] - d.start[0]);
          const height = Math.abs(d.current[1] - d.start[1]);
          if (width > 0.01 && height > 0.01)
            region = { kind: state.shape, rect: { x, y, width, height } };
        } else if (d.points.length >= 3) {
          region = { kind: 'path', points: d.points };
        }
        if (region) add(region);
        ctx.refresh();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
      window.addEventListener('keydown', cancel);
    };
    const options = ctx.options<RedactOptions>('redact') ?? REDACT_DEFAULT_OPTIONS;
    const shown = (r: Redaction): Region =>
      state.transform?.id === r.id
        ? state.transform.region
        : state.drag?.id === r.id
          ? (state.drag.region as Region)
          : r.region;
    const shape = (r: Redaction, i: number) => {
      const selected = state.selected === r.id;
      const dragging = state.drag?.id === r.id || state.transform?.id === r.id;
      const region = shown(r);
      const stroke = selected ? 'var(--sealpixel-color-accent)' : 'rgba(255,255,255,0.9)';
      const fill = dragging ? 'rgba(91,141,239,0.25)' : 'rgba(255,255,255,0.08)';
      // Press selects; moving the pointer drags the region and commits one update on release.
      const pick = (e: PointerEvent) => {
        e.stopPropagation();
        e.preventDefault();
        state.selected = r.id;
        // preventDefault above keeps the browser from focusing the region.
        (e.currentTarget as SVGElement).focus({ preventScroll: true });
        const start = toN(e);
        state.drag = { id: r.id, region: r.region, start };
        const move = (ev: PointerEvent) => {
          if (!state.drag) return;
          const q = toN(ev);
          state.drag.region = translateRegion(r.region, q[0] - start[0], q[1] - start[1], W, H);
          ctx.refresh();
        };
        const up = () => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          window.removeEventListener('pointercancel', up);
          const d = state.drag;
          state.drag = null;
          if (d && JSON.stringify(d.region) !== JSON.stringify(r.region)) {
            ctx.dispatch({ type: 'redact.update', id: opId(), regionId: r.id, region: d.region });
          }
          ctx.refresh();
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
      };
      // The keyboard moves the region through the same transient drag as the
      // pointer and commits one update when the key is released.
      const commit = () => {
        const d = state.drag;
        if (!d?.keys || d.id !== r.id) return;
        state.drag = null;
        if (JSON.stringify(d.region) !== JSON.stringify(r.region)) {
          ctx.dispatch({ type: 'redact.update', id: opId(), regionId: r.id, region: d.region });
        }
        ctx.refresh();
      };
      const keys = elementKeys(ctx.stage, {
        select: () => {
          if (state.selected === r.id) return;
          state.selected = r.id;
          ctx.refresh();
        },
        move: (dx, dy) => {
          if (state.drawing || state.transform || (state.drag && !state.drag.keys)) return;
          const base = state.drag?.id === r.id ? state.drag.region : r.region;
          state.drag = {
            id: r.id,
            region: translateRegion(base, dx, dy, W, H),
            start: [0, 0],
            keys: true,
          };
          ctx.refresh();
        },
        commit,
        remove: (el) => {
          commit();
          // Focus moves on before the region goes, so Tab stays in the editor.
          const next = doc.regions[i + 1] ?? doc.regions[i - 1] ?? null;
          state.selected = next?.id ?? null;
          state.focusPending = next?.id ?? null;
          if (!next) focusEditor(el);
          ctx.dispatch({ type: 'redact.remove', id: opId(), regionId: r.id });
        },
        escape: () => {
          // Mid-drawing the key belongs to the drawing: the canvas listener drops it.
          if (state.drawing) return false;
          const open = state.selected !== null || !!state.drag?.keys;
          if (state.drag?.keys) state.drag = null;
          state.selected = null;
          ctx.refresh();
          return open;
        },
      });
      const label = ctx.t('redact.region', { n: i + 1 });
      if (region.kind === 'rect') {
        const q = region.rect;
        return svg`<rect data-interactive data-region=${r.id} tabindex="0" role="button" aria-pressed=${selected ? 'true' : 'false'} aria-label=${label} ${focusWhen(state, r.id)} x=${q.x * W} y=${q.y * H} width=${q.width * W} height=${q.height * H} transform=${turnOf(region, W, H)} fill=${fill} stroke=${stroke} stroke-width=${sw} stroke-dasharray=${`${4 / zoom} ${3 / zoom}`} style="cursor:move" @pointerdown=${pick} @focus=${keys.focus} @blur=${keys.blur} @keydown=${keys.keydown} @keyup=${keys.keyup} />`;
      }
      if (region.kind === 'ellipse') {
        const q = region.rect;
        return svg`<ellipse data-interactive data-region=${r.id} tabindex="0" role="button" aria-pressed=${selected ? 'true' : 'false'} aria-label=${label} ${focusWhen(state, r.id)} cx=${(q.x + q.width / 2) * W} cy=${(q.y + q.height / 2) * H} rx=${(q.width / 2) * W} ry=${(q.height / 2) * H} transform=${turnOf(region, W, H)} fill=${fill} stroke=${stroke} stroke-width=${sw} stroke-dasharray=${`${4 / zoom} ${3 / zoom}`} style="cursor:move" @pointerdown=${pick} @focus=${keys.focus} @blur=${keys.blur} @keydown=${keys.keydown} @keyup=${keys.keyup} />`;
      }
      const d = region.points
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0] * W} ${p[1] * H}`)
        .join(' ');
      return svg`<path data-interactive data-region=${r.id} tabindex="0" role="button" aria-pressed=${selected ? 'true' : 'false'} aria-label=${label} ${focusWhen(state, r.id)} d=${`${d} Z`} fill=${fill} stroke=${stroke} stroke-width=${sw} stroke-dasharray=${`${4 / zoom} ${3 / zoom}`} style="cursor:move" @pointerdown=${pick} @focus=${keys.focus} @blur=${keys.blur} @keydown=${keys.keydown} @keyup=${keys.keyup} />`;
    };
    const selectedRegion = doc.regions.find((r) => r.id === state.selected) ?? null;
    const regionBox = (r: Redaction): Rect => {
      const region = shown(r);
      if (region.kind === 'path') return pointsBox(region.points);
      if (!region.rotation) return region.rect;
      // A turned box: the bounds of its turned corners.
      return pointsBox(corners(describe(region, W, H)).map((p) => [p[0] / W, p[1] / H]));
    };
    // Handles on the selected region: eight to resize, one below to turn. A
    // drag maps the pointer through the region's frame and commits one
    // update on release; see region-transform.ts for what the log gets.
    const transformHandles = (r: Redaction) => {
      const frame = describe(shown(r), W, H);
      const c = corners(frame);
      const mid = (a: [number, number], b: [number, number]): [number, number] => [
        (a[0] + b[0]) / 2,
        (a[1] + b[1]) / 2,
      ];
      const at: [ResizeHandle, [number, number]][] = [
        ['nw', c[0] as [number, number]],
        ['n', mid(c[0] as [number, number], c[1] as [number, number])],
        ['ne', c[1] as [number, number]],
        ['e', mid(c[1] as [number, number], c[2] as [number, number])],
        ['se', c[2] as [number, number]],
        ['s', mid(c[2] as [number, number], c[3] as [number, number])],
        ['sw', c[3] as [number, number]],
        ['w', mid(c[3] as [number, number], c[0] as [number, number])],
      ];
      const cos = Math.cos(frame.rotation);
      const sin = Math.sin(frame.rotation);
      const stem = 28 / zoom;
      const bottom = mid(c[2] as [number, number], c[3] as [number, number]);
      const knob: [number, number] = [bottom[0] - sin * stem, bottom[1] + cos * stem];
      const keyed = state.transform?.keys && state.transform.id === r.id ? state.transform : null;
      // The slider shows the angle the keys set last, not the angle of the
      // stored region, so its value never jumps and Home and End are absolute.
      const angle =
        keyed?.degrees ??
        sliderAngle(
          state.angle,
          r.id,
          r.region,
          (describe(r.region, W, H).rotation * 180) / Math.PI,
        );
      const degrees = Math.round(angle);
      const hr = 7 / zoom;
      // The keys on a focused handle drive the same transient transform as a
      // pointer drag, from the frame they reached so far, and the release
      // commits one update. A step that would leave the image is skipped.
      const step = (next: (f: Frame) => Frame, degrees?: number) => {
        if (state.drawing || state.drag || (state.transform && !keyed)) return;
        const origin = keyed?.origin ?? r.region;
        const from = keyed?.from ?? describe(origin, W, H);
        const to = next(keyed?.frame ?? from);
        const region = transformRegion(origin, from, to, W, H);
        if (!region) return;
        state.transform = {
          id: r.id,
          origin,
          from,
          region,
          keys: true,
          frame: to,
          ...(degrees === undefined ? {} : { degrees }),
        };
        ctx.refresh();
      };
      const commitKeys = (e: Event) => {
        const t = state.transform;
        if (!t?.keys || t.id !== r.id) return;
        state.transform = null;
        if (t.degrees !== undefined) {
          state.angle = { id: r.id, degrees: t.degrees, of: JSON.stringify(t.region) };
        }
        if (JSON.stringify(t.region) !== JSON.stringify(t.origin)) {
          ctx.dispatch({ type: 'redact.update', id: opId(), regionId: r.id, region: t.region });
          const src = ctx.state.source;
          if (src && t.frame && t.frame.rotation === t.from.rotation) {
            const size = describe(t.region, src.width, src.height);
            announce(
              e.target as Element,
              ctx.t('stage.size', {
                width: Math.round(size.width),
                height: Math.round(size.height),
              }),
            );
          }
        }
        ctx.refresh();
      };
      const cancelKeys = () => {
        if (!state.transform?.keys) return false;
        state.transform = null;
        ctx.refresh();
        return true;
      };
      const handleKeys = (id: ResizeHandle) =>
        elementKeys(ctx.stage, {
          select: () => {},
          move: (dx, dy) => step((f) => resize(f, id, dx * W, dy * H, 6 / zoom)),
          commit: commitKeys,
          remove: () => {},
          escape: cancelKeys,
        });
      const turnKeys = sliderKeys(
        { min: -180, max: 180, step: 1, largeStep: 15 },
        {
          // No snap to the quarter here: it would swallow every small step.
          // The step turns the frame by the change of the slider's value.
          set: (next) => {
            const degrees = next(angle);
            step(
              (f) => ({ ...f, rotation: f.rotation + ((degrees - angle) * Math.PI) / 180 }),
              degrees,
            );
          },
          commit: commitKeys,
          escape: cancelKeys,
        },
      );
      const begin = (handle: ResizeHandle | 'rotate') => (e: PointerEvent) => {
        e.stopPropagation();
        e.preventDefault();
        const start = ctx.stage.toImage(e.clientX, e.clientY);
        const origin = r.region;
        const from = describe(origin, W, H);
        const startAngle = Math.atan2(start.y - from.cy, start.x - from.cx);
        state.transform = { id: r.id, origin, from, region: origin };
        const move = (ev: PointerEvent) => {
          if (!state.transform) return;
          const q = ctx.stage.toImage(ev.clientX, ev.clientY);
          const next =
            handle === 'rotate'
              ? {
                  ...from,
                  rotation: snapAngle(
                    from.rotation + Math.atan2(q.y - from.cy, q.x - from.cx) - startAngle,
                  ),
                }
              : resize(from, handle, q.x - start.x, q.y - start.y, 6 / zoom);
          const region = transformRegion(origin, from, next, W, H);
          if (region) state.transform.region = region;
          ctx.refresh();
        };
        const up = () => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          window.removeEventListener('pointercancel', up);
          const t = state.transform;
          state.transform = null;
          if (t && JSON.stringify(t.region) !== JSON.stringify(origin)) {
            ctx.dispatch({ type: 'redact.update', id: opId(), regionId: r.id, region: t.region });
          }
          ctx.refresh();
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
      };
      const cursor: Record<ResizeHandle, string> = {
        nw: 'nwse-resize',
        se: 'nwse-resize',
        ne: 'nesw-resize',
        sw: 'nesw-resize',
        n: 'ns-resize',
        s: 'ns-resize',
        e: 'ew-resize',
        w: 'ew-resize',
      };
      return svg`
        <line x1=${bottom[0]} y1=${bottom[1]} x2=${knob[0]} y2=${knob[1]} stroke="var(--sealpixel-color-accent)" stroke-width=${sw} pointer-events="none" />
        ${at.map(([id, p]) => {
          const k = handleKeys(id);
          return svg`<circle data-interactive data-handle=${id} tabindex="0" role="button" aria-label=${ctx.t(`handle.${id}`)} cx=${p[0]} cy=${p[1]} r=${hr} fill="white" stroke="var(--sealpixel-color-accent)" stroke-width=${sw} style=${`cursor:${cursor[id]}`} @pointerdown=${begin(id)} @keydown=${k.keydown} @keyup=${k.keyup} @blur=${k.blur} />`;
        })}
        <circle data-interactive data-handle="rotate" tabindex="0" role="slider" aria-label=${ctx.t('redact.rotate')} aria-valuemin="-180" aria-valuemax="180" aria-valuenow=${degrees} aria-valuetext=${`${degrees}°`} cx=${knob[0]} cy=${knob[1]} r=${hr * 1.15} fill="var(--sealpixel-color-accent)" stroke="white" stroke-width=${sw} style="cursor:grab" @pointerdown=${begin('rotate')} @keydown=${turnKeys.keydown} @keyup=${turnKeys.keyup} @blur=${turnKeys.blur} />
      `;
    };
    const drawing = state.drawing;
    let live = svg``;
    if (drawing) {
      if (state.shape === 'ellipse') {
        const x = Math.min(drawing.start[0], drawing.current[0]) * W;
        const y = Math.min(drawing.start[1], drawing.current[1]) * H;
        const rx = (Math.abs(drawing.current[0] - drawing.start[0]) * W) / 2;
        const ry = (Math.abs(drawing.current[1] - drawing.start[1]) * H) / 2;
        live = svg`<ellipse cx=${x + rx} cy=${y + ry} rx=${rx} ry=${ry} fill="rgba(91,141,239,0.2)" stroke="var(--sealpixel-color-accent)" stroke-width=${sw} />`;
      } else if (state.shape === 'rect') {
        const x = Math.min(drawing.start[0], drawing.current[0]) * W;
        const y = Math.min(drawing.start[1], drawing.current[1]) * H;
        live = svg`<rect x=${x} y=${y} width=${Math.abs(drawing.current[0] - drawing.start[0]) * W} height=${Math.abs(drawing.current[1] - drawing.start[1]) * H} fill="rgba(91,141,239,0.2)" stroke="var(--sealpixel-color-accent)" stroke-width=${sw} />`;
      } else {
        const d = drawing.points
          .map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0] * W} ${p[1] * H}`)
          .join(' ');
        live = svg`<path d=${d} fill="rgba(91,141,239,0.2)" stroke="var(--sealpixel-color-accent)" stroke-width=${sw} />`;
      }
    }
    return svg`
      <rect data-interactive data-canvas tabindex="0" role="button" aria-label=${ctx.t('redact.add')} x="0" y="0" width=${W} height=${H} fill="transparent" stroke-width=${2 / zoom} style="cursor:crosshair" @pointerdown=${down} @keydown=${addKey} />
      ${doc.regions.map(shape)}
      ${selectedRegion && options.transform ? transformHandles(selectedRegion) : nothing}
      ${
        selectedRegion
          ? deleteHandle(
              toPx(regionBox(selectedRegion), W, H),
              ctx.stage,
              ctx.t('redact.remove'),
              () => {
                state.selected = null;
                ctx.dispatch({ type: 'redact.remove', id: opId(), regionId: selectedRegion.id });
              },
            )
          : nothing
      }
      ${live}
    `;
  },
};

/** The SVG transform that turns a rect or an ellipse about its centre, or nothing. */
function turnOf(region: Region, W: number, H: number): string | typeof nothing {
  if (region.kind === 'path' || !region.rotation) return nothing;
  const cx = (region.rect.x + region.rect.width / 2) * W;
  const cy = (region.rect.y + region.rect.height / 2) * H;
  return `rotate(${(region.rotation * 180) / Math.PI} ${cx} ${cy})`;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}
function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
