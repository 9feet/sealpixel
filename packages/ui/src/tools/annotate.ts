import type { Color, Rect } from '@sealpixel/core';
import { ANNOTATE_DEFAULT_OPTIONS, type AnnotateOptions, colorFromHex } from '@sealpixel/plugins';
import { html, nothing, type SVGTemplateResult, svg } from 'lit';
import { icons } from '../icons.js';
import type { UiTool, UiToolContext } from '../tool.js';
import { beforeCrop, type CropLike, cropBox, cropClipPath } from './crop-mask.js';
import { deleteHandle, pointsBox, toPx } from './delete-handle.js';
import { opId } from './finetune.js';
import { toolState } from './instance-state.js';
import {
  announce,
  dragBox,
  elementKeys,
  focusEditor,
  focusWhen,
  type KeptAngle,
  newShapeBox,
  octagonIn,
  screenCorners,
  sliderAngle,
  sliderKeys,
  viewOf,
} from './keys.js';
import {
  corners,
  type Frame,
  mapPoints,
  type ResizeHandle,
  resize,
  slide,
  snapAngle,
} from './region-transform.js';

type Point = [number, number];
interface Stroke {
  color: Color;
  width: number;
}
type Shape =
  | {
      kind: 'rect';
      rect: Rect;
      stroke?: Stroke | undefined;
      fill?: Color | undefined;
      radius?: number | undefined;
      rotation?: number | undefined;
    }
  | {
      kind: 'ellipse';
      rect: Rect;
      stroke?: Stroke | undefined;
      fill?: Color | undefined;
      rotation?: number | undefined;
    }
  | { kind: 'line'; from: Point; to: Point; stroke: Stroke }
  | { kind: 'arrow'; from: Point; to: Point; stroke: Stroke; head?: number | undefined }
  | {
      kind: 'path';
      points: Point[];
      stroke: Stroke;
      closed?: boolean | undefined;
      fill?: Color | undefined;
    }
  | {
      kind: 'text';
      rect: Rect;
      text: string;
      font: string;
      size: number;
      color: Color;
      align?: 'left' | 'center' | 'right' | undefined;
      lineHeight?: number | undefined;
      background?: Color | undefined;
      padding?: number | undefined;
      rotation?: number | undefined;
    };
interface Annotation {
  id: string;
  shape: Shape;
}
interface AnnotateDoc {
  shapes: Annotation[];
}

type Kind = Shape['kind'];
const KINDS: Kind[] = ['rect', 'ellipse', 'line', 'arrow', 'path', 'text'];

interface AnnotateState {
  kind: Kind;
  stroke: Color;
  width: number;
  fill: Color | null;
  /** Once the user picked a colour or width, option defaults stop overriding them. */
  strokeTouched: boolean;
  selected: string | null;
  drawing: { start: Point; current: Point; points: Point[] } | null;
  /** A move in progress; `keys` when the arrow keys drive it, so a pointer drag is told apart. */
  drag: { id: string; shape: Shape; start: Point; keys?: true } | null;
  /**
   * A handle drag on the selected shape: what it started from and what it
   * stands for now. `keys` when the keys on a focused handle drive it;
   * `frame` is then the frame the keys have reached, for a boxed shape, and
   * `degrees` the turn slider's value during a key gesture on it.
   */
  transform: {
    id: string;
    origin: Shape;
    shape: Shape;
    keys?: true;
    frame?: Frame;
    degrees?: number;
  } | null;
  /** The turn slider's angle for the selected shape; see `KeptAngle`. */
  angle: KeptAngle | null;
  editingText: string | null;
  /** The shape that takes keyboard focus on the next render: just added, or next after a deletion. */
  focusPending: string | null;
}
const createAnnotateState = (): AnnotateState => ({
  kind: 'rect',
  stroke: [1, 0.2, 0.2, 1],
  width: 4,
  fill: null,
  strokeTouched: false,
  selected: null,
  drawing: null,
  drag: null,
  transform: null,
  angle: null,
  editingText: null,
  focusPending: null,
});

const hex = (c: Color) =>
  `#${[c[0], c[1], c[2]]
    .map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
const fromHex = (h: string, alpha = 1): Color => [
  Number.parseInt(h.slice(1, 3), 16) / 255,
  Number.parseInt(h.slice(3, 5), 16) / 255,
  Number.parseInt(h.slice(5, 7), 16) / 255,
  alpha,
];

/** Three rules, weighted to the edge they align to. */
const ALIGN_ICON = {
  left: icons.alignLeft,
  center: icons.alignCenter,
  right: icons.alignRight,
} as const;

/**
 * Keeps the preview clipped to what the crop keeps. Called on activate and on
 * every panel render, so an undo that changes the crop is picked up too.
 */
function clipToCrop(ctx: UiToolContext): void {
  const crop = (ctx.session.getDocument() as unknown as { crop?: CropLike }).crop;
  const preview = ctx.state.preview;
  ctx.clipPreview(preview ? cropClipPath(crop, preview.image.width, preview.image.height) : null);
}

export const annotateTool: UiTool = {
  id: 'annotate',
  icon: icons.annotate,
  label: 'tool.annotate',
  activate: (ctx) => {
    clipToCrop(ctx);
    ctx.session.setPreviewTransform(beforeCrop);
  },
  deactivate: (ctx) => {
    const state = toolState(ctx, createAnnotateState);
    state.drawing = null;
    state.drag = null;
    state.transform = null;
    state.selected = null;
    state.editingText = null;
    state.focusPending = null;
    state.angle = null;
    ctx.clipPreview(null);
    ctx.session.setPreviewTransform(null);
  },
  panel: (ctx: UiToolContext) => {
    const state = toolState(ctx, createAnnotateState);
    clipToCrop(ctx);
    const doc = (ctx.document as unknown as { annotate: AnnotateDoc }).annotate;
    const options = ctx.options<AnnotateOptions>('annotate') ?? ANNOTATE_DEFAULT_OPTIONS;
    if (!options.shapes.includes(state.kind)) state.kind = options.shapes[0] ?? 'rect';
    if (!state.strokeTouched) {
      state.stroke = colorFromHex(options.defaultStroke.color);
      state.width = options.defaultStroke.width;
    }
    const kinds = options.shapes;
    const sel = doc.shapes.find((s) => s.id === state.selected) ?? null;
    const update = (shape: Shape) =>
      sel && ctx.dispatch({ type: 'annotate.update', id: opId(), shapeId: sel.id, shape });
    const strokeOf = (s: Shape): Stroke | undefined => ('stroke' in s ? s.stroke : undefined);
    const currentStroke = sel ? strokeOf(sel.shape) : { color: state.stroke, width: state.width };
    const currentFill = sel ? ('fill' in sel.shape ? (sel.shape.fill ?? null) : null) : state.fill;
    const setStroke = (patch: Partial<Stroke>) => {
      const next = {
        color: currentStroke?.color ?? state.stroke,
        width: currentStroke?.width ?? state.width,
        ...patch,
      };
      state.stroke = next.color;
      state.width = next.width;
      state.strokeTouched = true;
      if (sel && 'stroke' in sel.shape) update({ ...sel.shape, stroke: next } as Shape);
      else if (sel && sel.shape.kind === 'text') update({ ...sel.shape, color: next.color });
      else ctx.refresh();
    };
    const text =
      sel && sel.shape.kind === 'text' ? (sel.shape as Extract<Shape, { kind: 'text' }>) : null;
    /** Patches the selected text shape; every typography control goes through it. */
    const setText = (patch: Partial<Extract<Shape, { kind: 'text' }>>) => {
      if (text) update({ ...text, ...patch } as Shape);
    };
    /**
     * Colour, as a palette of discs plus a well. The palette alone is the whole
     * control when the options enforce one.
     */
    const colorField = (labelKey: string, current: string, set: (c: Color) => void) => html`
      <label class="field">
        <span>${ctx.t(labelKey)}</span>
        ${
          options.palette.length > 0
            ? html`<div class="swatches" role="group" aria-label=${ctx.t(labelKey)}>
                ${options.palette.map((h) => html`<button type="button" class="swatch" data-swatch=${h} style=${`background:${h}`} aria-label=${h} aria-pressed=${current === h.slice(0, 7) ? 'true' : 'false'} @click=${() => set(colorFromHex(h))}></button>`)}
              </div>`
            : nothing
        }
        ${
          !options.enforce || options.palette.length === 0
            ? html`<input data-field="stroke" type="color" .value=${current} @change=${(e: Event) => set(fromHex((e.target as HTMLInputElement).value))} />`
            : nothing
        }
      </label>`;
    const setFill = (fill: Color | null) => {
      state.fill = fill;
      if (
        sel &&
        (sel.shape.kind === 'rect' || sel.shape.kind === 'ellipse' || sel.shape.kind === 'path')
      ) {
        const { fill: _drop, ...rest } = sel.shape as Shape & { fill?: Color };
        update((fill ? { ...rest, fill } : rest) as Shape);
      } else ctx.refresh();
    };
    return html`
      <div class="row choice" role="group" aria-label=${ctx.t('annotate.shape')}>
        <div class="group">
        ${kinds.map(
          (k) =>
            html`<sealpixel-button data-kind=${k} ?pressed=${state.kind === k} .label=${ctx.t(`annotate.kind.${k}`)} @click=${() => {
              state.kind = k;
              state.selected = null;
              ctx.refresh();
            }}>${ICONS[k]}</sealpixel-button>`,
        )}
      </div>
      </div>
      <div class="rows">
      ${
        // A text shape has a colour, a plate and typography; it has no stroke
        // width and no fill, and offering them meant two controls that moved
        // and changed nothing. Every other shape has the stroke set and never
        // a font size.
        text
          ? html`
            <label class="field">
              <span>${ctx.t('annotate.text')}</span>
              <textarea data-field="text" rows="1" .value=${text.text} @input=${(e: Event) => {
                state.editingText = (e.target as HTMLTextAreaElement).value;
              }} @change=${(e: Event) => {
                state.editingText = null;
                setText({ text: (e.target as HTMLTextAreaElement).value });
              }}></textarea>
            </label>
            ${colorField('annotate.color', hex(text.color), (c) => setStroke({ color: c }))}
            ${
              // A text background is a fill, so `fill: false` hides it like the shape fill.
              options.fill
                ? html`<label class="field">
              <span>${ctx.t('annotate.background')}</span>
              <input data-field="background" type="color" .value=${hex(text.background ?? [1, 1, 1, 1])} @change=${(e: Event) => setText({ background: fromHex((e.target as HTMLInputElement).value) })} />
            </label>`
                : nothing
            }
            ${
              text.background
                ? html`<sealpixel-button variant="ghost" data-action="no-background" .label=${ctx.t('annotate.noBackground')} @click=${() => setText({ background: undefined })}>${ctx.t('annotate.noBackground')}</sealpixel-button>`
                : nothing
            }
            ${
              options.fonts.length > 1
                ? html`<label class="field"><span>${ctx.t('annotate.font')}</span>
                  <select data-field="font" @change=${(e: Event) => setText({ font: (e.target as HTMLSelectElement).value })}>
                    ${options.fonts.map((f) => html`<option value=${f.id} ?selected=${text.font === f.id}>${f.label ?? f.id.replace(/^font\./, '')}</option>`)}
                  </select></label>`
                : nothing
            }
            <sealpixel-stepper data-param="size" .label=${ctx.t('annotate.size')} .value=${text.size} .min=${options.sizeRange.min} .max=${options.sizeRange.max} .step=${options.sizeRange.step} unit="px" @commit=${(e: CustomEvent<number>) => setText({ size: e.detail })}></sealpixel-stepper>
            <sealpixel-stepper data-param="line-height" .label=${ctx.t('annotate.lineHeight')} .value=${text.lineHeight ?? 1.2} .min=${0.8} .max=${3} .step=${0.05} .decimals=${2} @commit=${(e: CustomEvent<number>) => setText({ lineHeight: e.detail })}></sealpixel-stepper>
            <div class="field">
              <span>${ctx.t('annotate.align')}</span>
              <div class="group" role="group" aria-label=${ctx.t('annotate.align')}>
                ${(['left', 'center', 'right'] as const).map(
                  (a) =>
                    html`<sealpixel-button data-align=${a} ?pressed=${(text.align ?? 'left') === a} .label=${ctx.t(`annotate.align.${a}`)} @click=${() => setText({ align: a })}>${ALIGN_ICON[a]}</sealpixel-button>`,
                )}
              </div>
            </div>`
          : html`
            ${colorField('annotate.stroke', hex(currentStroke?.color ?? state.stroke), (c) => setStroke({ color: c }))}
            <sealpixel-stepper data-param="width" .label=${ctx.t('annotate.width')} .value=${currentStroke?.width ?? state.width} .min=${options.widthRange.min} .max=${options.widthRange.max} .step=${options.widthRange.step} unit="px" @commit=${(e: CustomEvent<number>) => setStroke({ width: e.detail })}></sealpixel-stepper>
            ${
              options.fill
                ? html`<label class="field check">
              <input data-field="fill-enabled" type="checkbox" .checked=${currentFill !== null} @change=${(e: Event) => setFill((e.target as HTMLInputElement).checked ? (currentFill ?? [1, 1, 1, 0.5]) : null)} />
              <span>${ctx.t('annotate.fill')}</span>
            </label>`
                : nothing
            }
            ${
              currentFill
                ? html`<label class="field"><span>${ctx.t('annotate.fillColor')}</span><input data-field="fill" type="color" .value=${hex(currentFill)} @change=${(e: Event) => setFill(fromHex((e.target as HTMLInputElement).value, currentFill[3]))} /></label>`
                : nothing
            }`
      }
      </div>
    `;
  },
  overlay: (ctx: UiToolContext) => {
    const state = toolState(ctx, createAnnotateState);
    const doc = (ctx.document as unknown as { annotate: AnnotateDoc }).annotate;
    const { width: W, height: H, zoom } = ctx.stage;
    if (!W || !H) return svg``;
    const sw = 1.5 / zoom;
    const toN = (e: PointerEvent): Point => {
      const p = ctx.stage.toImage(e.clientX, e.clientY);
      return [clamp01(p.x / W), clamp01(p.y / H)];
    };
    // Enter or Space on the focused image adds a shape of the current kind in
    // the middle of what is in view; the arrow keys and the handles take it
    // from there.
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
      const points = octagonIn(box);
      const [start, current] = screenCorners(box, ctx.stage);
      const shape = shapeFromDrawing(
        {
          start,
          current,
          points: [...points, points[0] as Point],
        },
        state.kind,
        ctx,
      );
      if (!shape) return;
      const id = opId();
      ctx.dispatch({ type: 'annotate.add', id, shape });
      state.selected = id;
      state.focusPending = id;
      ctx.refresh();
    };
    const down = (e: PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      const p = toN(e);
      state.selected = null;
      state.drawing = { start: p, current: p, points: [p] };
      const move = (ev: PointerEvent) => {
        if (!state.drawing) return;
        const q = toN(ev);
        state.drawing.current = q;
        const last = state.drawing.points[state.drawing.points.length - 1] as Point;
        if (Math.hypot(q[0] - last[0], q[1] - last[1]) > 0.003) state.drawing.points.push(q);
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
        const shape = shapeFromDrawing(d, state.kind, ctx);
        if (shape) {
          const id = opId();
          ctx.dispatch({ type: 'annotate.add', id, shape });
          state.selected = id;
          state.focusPending = id;
        }
        ctx.refresh();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
      window.addEventListener('keydown', cancel);
    };
    const pick = (a: Annotation) => (e: PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      state.selected = a.id;
      // preventDefault above keeps the browser from focusing the shape.
      (e.currentTarget as SVGElement).focus({ preventScroll: true });
      const start = toN(e);
      state.drag = { id: a.id, shape: a.shape, start };
      const move = (ev: PointerEvent) => {
        if (!state.drag) return;
        const q = toN(ev);
        state.drag.shape = translate(a.shape, q[0] - start[0], q[1] - start[1], W, H);
        ctx.refresh();
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        const d = state.drag;
        state.drag = null;
        if (d && JSON.stringify(d.shape) !== JSON.stringify(a.shape)) {
          ctx.dispatch({ type: 'annotate.update', id: opId(), shapeId: a.id, shape: d.shape });
        }
        ctx.refresh();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    };
    const selected = doc.shapes.find((s) => s.id === state.selected) ?? null;
    const shown = (a: Annotation): Shape =>
      state.transform?.id === a.id
        ? state.transform.shape
        : state.drag?.id === a.id
          ? (state.drag.shape as Shape)
          : a.shape;
    const outline = (a: Annotation, i: number): SVGTemplateResult => {
      const dragging = state.drag?.id === a.id || state.transform?.id === a.id;
      const s = shown(a);
      const selected = state.selected === a.id;
      // The keyboard moves the shape through the same transient drag as the
      // pointer and commits one update when the key is released.
      const commit = () => {
        const d = state.drag;
        if (!d?.keys || d.id !== a.id) return;
        state.drag = null;
        if (JSON.stringify(d.shape) !== JSON.stringify(a.shape)) {
          ctx.dispatch({ type: 'annotate.update', id: opId(), shapeId: a.id, shape: d.shape });
        }
        ctx.refresh();
      };
      const keys = elementKeys(ctx.stage, {
        select: () => {
          if (state.selected === a.id) return;
          state.selected = a.id;
          ctx.refresh();
        },
        move: (dx, dy) => {
          if (state.drawing || state.transform || (state.drag && !state.drag.keys)) return;
          const base = state.drag?.id === a.id ? state.drag.shape : a.shape;
          state.drag = {
            id: a.id,
            shape: translate(base, dx, dy, W, H),
            start: [0, 0],
            keys: true,
          };
          ctx.refresh();
        },
        commit,
        remove: (el) => {
          commit();
          // Focus moves on before the shape goes, so Tab stays in the editor.
          const next = doc.shapes[i + 1] ?? doc.shapes[i - 1] ?? null;
          state.selected = next?.id ?? null;
          state.focusPending = next?.id ?? null;
          if (!next) focusEditor(el);
          ctx.dispatch({ type: 'annotate.remove', id: opId(), shapeId: a.id });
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
      const label = ctx.t('annotate.shapeLabel', {
        kind: ctx.t(`annotate.kind.${s.kind}`),
        n: i + 1,
      });
      const pressed = selected ? 'true' : 'false';
      const stroke = selected ? 'var(--sealpixel-color-accent)' : 'rgba(255,255,255,0.7)';
      const dash = `${4 / zoom} ${3 / zoom}`;
      // Almost transparent fill keeps the interior grabbable without hiding the pixels.
      const fill = 'rgba(255,255,255,0.001)';
      const grab = Math.max(sw * 6, 8 / zoom);
      // While moving, draw the shape itself so the user sees what lands.
      const ghost = dragging ? preview(s, W, H, sw) : svg``;
      switch (s.kind) {
        case 'rect':
        case 'text': {
          const r = s.rect;
          return svg`${ghost}<rect data-interactive data-shape=${a.id} tabindex="0" role="button" aria-pressed=${pressed} aria-label=${label} ${focusWhen(state, a.id)} @focus=${keys.focus} @blur=${keys.blur} @keydown=${keys.keydown} @keyup=${keys.keyup} x=${r.x * W} y=${r.y * H} width=${Math.max(r.width * W, 2)} height=${Math.max(r.height * H, 2)} transform=${turnOf(s, W, H)} fill=${fill} stroke=${stroke} stroke-width=${sw} stroke-dasharray=${dash} style="cursor:move" @pointerdown=${pick(a)} />`;
        }
        case 'ellipse': {
          const r = s.rect;
          return svg`${ghost}<ellipse data-interactive data-shape=${a.id} tabindex="0" role="button" aria-pressed=${pressed} aria-label=${label} ${focusWhen(state, a.id)} @focus=${keys.focus} @blur=${keys.blur} @keydown=${keys.keydown} @keyup=${keys.keyup} cx=${(r.x + r.width / 2) * W} cy=${(r.y + r.height / 2) * H} rx=${Math.max((r.width / 2) * W, 1)} ry=${Math.max((r.height / 2) * H, 1)} transform=${turnOf(s, W, H)} fill=${fill} stroke=${stroke} stroke-width=${sw} stroke-dasharray=${dash} style="cursor:move" @pointerdown=${pick(a)} />`;
        }
        case 'line':
        case 'arrow':
          return svg`${ghost}<line data-interactive data-shape=${a.id} tabindex="0" role="button" aria-pressed=${pressed} aria-label=${label} ${focusWhen(state, a.id)} @focus=${keys.focus} @blur=${keys.blur} @keydown=${keys.keydown} @keyup=${keys.keyup} x1=${s.from[0] * W} y1=${s.from[1] * H} x2=${s.to[0] * W} y2=${s.to[1] * H} stroke=${stroke} stroke-width=${grab} stroke-opacity="0.3" style="cursor:move" @pointerdown=${pick(a)} />`;
        case 'path': {
          const d = s.points
            .map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0] * W} ${p[1] * H}`)
            .join(' ');
          return svg`${ghost}<path data-interactive data-shape=${a.id} tabindex="0" role="button" aria-pressed=${pressed} aria-label=${label} ${focusWhen(state, a.id)} @focus=${keys.focus} @blur=${keys.blur} @keydown=${keys.keydown} @keyup=${keys.keyup} d=${d} fill="none" stroke=${stroke} stroke-width=${grab} stroke-opacity="0.3" style="cursor:move" @pointerdown=${pick(a)} />`;
        }
      }
    };
    let live = svg``;
    const d = state.drawing;
    if (d) {
      const shape = shapeFromDrawing(d, state.kind, ctx);
      if (shape) live = preview(shape, W, H, sw);
    }
    // Handles on the selected shape. A boxed shape (rect, ellipse, text) has
    // eight to resize and one below to turn, through its frame; a line or an
    // arrow has one at each end; a path scales and turns through its points.
    const transformHandles = (a: Annotation): SVGTemplateResult => {
      const s = shown(a);
      const hr = 7 / zoom;
      const track = (
        e: PointerEvent,
        onMove: (q: { x: number; y: number }, start: { x: number; y: number }) => Shape | null,
      ) => {
        e.stopPropagation();
        e.preventDefault();
        const start = ctx.stage.toImage(e.clientX, e.clientY);
        state.transform = { id: a.id, origin: a.shape, shape: a.shape };
        const move = (ev: PointerEvent) => {
          if (!state.transform) return;
          const next = onMove(ctx.stage.toImage(ev.clientX, ev.clientY), start);
          if (next) state.transform.shape = next;
          ctx.refresh();
        };
        const up = () => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          window.removeEventListener('pointercancel', up);
          const next = state.transform?.shape ?? a.shape;
          state.transform = null;
          if (JSON.stringify(next) !== JSON.stringify(a.shape)) {
            ctx.dispatch({ type: 'annotate.update', id: opId(), shapeId: a.id, shape: next });
          }
          ctx.refresh();
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
      };
      const origin = a.shape;
      // The keys on a focused handle drive the same transient transform as a
      // pointer drag and the release commits one update. A step that would
      // leave the image is skipped.
      const keyed = state.transform?.keys && state.transform.id === a.id ? state.transform : null;
      const setKeyed = (shape: Shape | null, frame?: Frame, degrees?: number) => {
        if (!shape) return;
        state.transform = {
          id: a.id,
          origin: keyed?.origin ?? origin,
          shape,
          keys: true,
          ...(frame ? { frame } : {}),
          ...(degrees === undefined ? {} : { degrees }),
        };
        ctx.refresh();
      };
      const busy = () => !!(state.drawing || state.drag || (state.transform && !keyed));
      const commitKeys = (e: Event) => {
        const t = state.transform;
        if (!t?.keys || t.id !== a.id) return;
        state.transform = null;
        if (t.degrees !== undefined) {
          state.angle = { id: a.id, degrees: t.degrees, of: JSON.stringify(t.shape) };
        }
        if (JSON.stringify(t.shape) !== JSON.stringify(t.origin)) {
          ctx.dispatch({ type: 'annotate.update', id: opId(), shapeId: a.id, shape: t.shape });
          const src = ctx.state.source;
          const turned = t.frame && t.frame.rotation !== frameOf(t.origin, 1, 1).rotation;
          if (src && t.frame && !turned) {
            const size = frameOf(t.shape, src.width, src.height);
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
      const handleKeys = (move: (dx: number, dy: number) => void) =>
        elementKeys(ctx.stage, {
          select: () => {},
          move: (dx, dy) => {
            if (!busy()) move(dx, dy);
          },
          commit: commitKeys,
          remove: () => {},
          escape: cancelKeys,
        });
      if (origin.kind === 'line' || origin.kind === 'arrow') {
        const ends = s as Extract<Shape, { kind: 'line' | 'arrow' }>;
        const end = (which: 'from' | 'to') => (e: PointerEvent) =>
          track(e, (q) => ({
            ...origin,
            [which]: [clamp01(q.x / W), clamp01(q.y / H)] as Point,
          }));
        const endKeys = (which: 'from' | 'to') =>
          handleKeys((dx, dy) => {
            const p = ends[which];
            setKeyed({ ...ends, [which]: [clamp01(p[0] + dx), clamp01(p[1] + dy)] as Point });
          });
        const fk = endKeys('from');
        const tk = endKeys('to');
        return svg`
          <circle data-interactive data-handle="from" tabindex="0" role="button" aria-label=${ctx.t('handle.from')} cx=${ends.from[0] * W} cy=${ends.from[1] * H} r=${hr} fill="white" stroke="var(--sealpixel-color-accent)" stroke-width=${sw} style="cursor:move" @pointerdown=${end('from')} @keydown=${fk.keydown} @keyup=${fk.keyup} @blur=${fk.blur} />
          <circle data-interactive data-handle="to" tabindex="0" role="button" aria-label=${ctx.t('handle.to')} cx=${ends.to[0] * W} cy=${ends.to[1] * H} r=${hr} fill="white" stroke="var(--sealpixel-color-accent)" stroke-width=${sw} style="cursor:move" @pointerdown=${end('to')} @keydown=${tk.keydown} @keyup=${tk.keyup} @blur=${tk.blur} />
        `;
      }
      const from = frameOf(origin, W, H);
      const frame = frameOf(s, W, H);
      const c = corners(frame) as Point[];
      const mid = (p: Point, q: Point): Point => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const [nw, ne, se, sw2] = c as [Point, Point, Point, Point];
      const at: [ResizeHandle, Point][] = [
        ['nw', nw],
        ['n', mid(nw, ne)],
        ['ne', ne],
        ['e', mid(ne, se)],
        ['se', se],
        ['s', mid(se, sw2)],
        ['sw', sw2],
        ['w', mid(sw2, nw)],
      ];
      const cos = Math.cos(frame.rotation);
      const sin = Math.sin(frame.rotation);
      const bottom = mid(se, sw2);
      const stem = 28 / zoom;
      const knob: Point = [bottom[0] - sin * stem, bottom[1] + cos * stem];
      // The slider shows the angle the keys set last, not the angle of the
      // stored shape, so its value never jumps and Home and End are absolute.
      const angle =
        keyed?.degrees ?? sliderAngle(state.angle, a.id, origin, (from.rotation * 180) / Math.PI);
      const degrees = Math.round(angle);
      const stepFrame = (next: (f: Frame) => Frame, degrees?: number) => {
        const to = next(keyed?.frame ?? from);
        const shape = shapeInFrame(origin, from, to, W, H);
        if (shape) setKeyed(shape, to, degrees);
      };
      const turnKeys = sliderKeys(
        { min: -180, max: 180, step: 1, largeStep: 15 },
        {
          // No snap to the quarter here: it would swallow every small step.
          // The step turns the frame by the change of the slider's value.
          set: (next) => {
            if (busy()) return;
            const degrees = next(angle);
            stepFrame(
              (f) => ({ ...f, rotation: f.rotation + ((degrees - angle) * Math.PI) / 180 }),
              degrees,
            );
          },
          commit: commitKeys,
          escape: cancelKeys,
        },
      );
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
      const grab = (handle: ResizeHandle) => (e: PointerEvent) =>
        track(e, (q, start) =>
          shapeInFrame(
            origin,
            from,
            resize(from, handle, q.x - start.x, q.y - start.y, 6 / zoom),
            W,
            H,
          ),
        );
      const turn = (e: PointerEvent) => {
        const start = ctx.stage.toImage(e.clientX, e.clientY);
        const startAngle = Math.atan2(start.y - from.cy, start.x - from.cx);
        track(e, (q) =>
          shapeInFrame(
            origin,
            from,
            {
              ...from,
              rotation: snapAngle(
                from.rotation + Math.atan2(q.y - from.cy, q.x - from.cx) - startAngle,
              ),
            },
            W,
            H,
          ),
        );
      };
      return svg`
        <line x1=${bottom[0]} y1=${bottom[1]} x2=${knob[0]} y2=${knob[1]} stroke="var(--sealpixel-color-accent)" stroke-width=${sw} pointer-events="none" />
        ${at.map(([id, p]) => {
          const k = handleKeys((dx, dy) =>
            stepFrame((f) => resize(f, id, dx * W, dy * H, 6 / zoom)),
          );
          return svg`<circle data-interactive data-handle=${id} tabindex="0" role="button" aria-label=${ctx.t(`handle.${id}`)} cx=${p[0]} cy=${p[1]} r=${hr} fill="white" stroke="var(--sealpixel-color-accent)" stroke-width=${sw} style=${`cursor:${cursor[id]}`} @pointerdown=${grab(id)} @keydown=${k.keydown} @keyup=${k.keyup} @blur=${k.blur} />`;
        })}
        <circle data-interactive data-handle="rotate" tabindex="0" role="slider" aria-label=${ctx.t('annotate.rotate')} aria-valuemin="-180" aria-valuemax="180" aria-valuenow=${degrees} aria-valuetext=${`${degrees}°`} cx=${knob[0]} cy=${knob[1]} r=${hr * 1.15} fill="var(--sealpixel-color-accent)" stroke="white" stroke-width=${sw} style="cursor:grab" @pointerdown=${turn} @keydown=${turnKeys.keydown} @keyup=${turnKeys.keyup} @blur=${turnKeys.blur} />
      `;
    };
    const options = ctx.options<AnnotateOptions>('annotate') ?? ANNOTATE_DEFAULT_OPTIONS;
    return svg`
      <rect data-interactive data-canvas tabindex="0" role="button" aria-label=${ctx.t('annotate.add')} x="0" y="0" width=${W} height=${H} fill="transparent" stroke-width=${2 / zoom} style="cursor:crosshair" @pointerdown=${down} @keydown=${addKey} />
      ${doc.shapes.map(outline)}
      ${selected && options.transform && !state.drag ? transformHandles(selected) : nothing}
      ${
        selected
          ? deleteHandle(
              toPx(bboxOf(shown(selected)), W, H),
              ctx.stage,
              ctx.t('annotate.delete'),
              () => {
                state.selected = null;
                ctx.dispatch({ type: 'annotate.remove', id: opId(), shapeId: selected.id });
              },
            )
          : nothing
      }
      ${live}
    `;
  },
};

/** The SVG transform that turns a boxed shape about its centre, or nothing. */
function turnOf(s: Shape, W: number, H: number): string | typeof nothing {
  if ((s.kind !== 'rect' && s.kind !== 'ellipse' && s.kind !== 'text') || !s.rotation)
    return nothing;
  const cx = (s.rect.x + s.rect.width / 2) * W;
  const cy = (s.rect.y + s.rect.height / 2) * H;
  return `rotate(${(s.rotation * 180) / Math.PI} ${cx} ${cy})`;
}

/** A shape's frame in preview pixels: its rect and rotation, or the box of its points. */
function frameOf(s: Shape, W: number, H: number): Frame {
  if (s.kind === 'rect' || s.kind === 'ellipse' || s.kind === 'text') {
    return {
      cx: (s.rect.x + s.rect.width / 2) * W,
      cy: (s.rect.y + s.rect.height / 2) * H,
      width: s.rect.width * W,
      height: s.rect.height * H,
      rotation: s.rotation ?? 0,
    };
  }
  const box = bboxOf(s);
  return {
    cx: (box.x + box.width / 2) * W,
    cy: (box.y + box.height / 2) * H,
    width: box.width * W,
    height: box.height * H,
    rotation: 0,
  };
}

/**
 * The shape a frame stands for. A boxed shape takes the frame's rect and its
 * rotation, the field left out at zero so an unturned shape reads as before;
 * a path maps its points from the old frame into the new one. Null when the
 * result would leave the image: the last one that fit stays.
 */
export function shapeInFrame(
  origin: Shape,
  from: Frame,
  to: Frame,
  W: number,
  H: number,
): Shape | null {
  const inside = (p: Point) =>
    p[0] >= -1e-9 && p[0] <= 1 + 1e-9 && p[1] >= -1e-9 && p[1] <= 1 + 1e-9;
  if (origin.kind === 'rect' || origin.kind === 'ellipse' || origin.kind === 'text') {
    if (!corners(to).every((p) => inside([p[0] / W, p[1] / H]))) return null;
    const { rotation: _dropped, ...rest } = origin;
    const rect = {
      x: (to.cx - to.width / 2) / W,
      y: (to.cy - to.height / 2) / H,
      width: to.width / W,
      height: to.height / H,
    };
    // Turns add up over drags: keep the angle within -180 to 180 degrees, as
    // the log accepts one full turn at most.
    const rotation = Math.atan2(Math.sin(to.rotation), Math.cos(to.rotation));
    return to.rotation === 0 ? { ...rest, rect } : { ...rest, rect, rotation };
  }
  const src = origin.kind === 'path' ? origin.points : [origin.from, origin.to];
  const mapped = mapPoints(
    src.map((p) => [p[0] * W, p[1] * H] as Point),
    from,
    to,
  ).map((p) => [p[0] / W, p[1] / H] as Point);
  if (!mapped.every(inside)) return null;
  if (origin.kind === 'path') return { ...origin, points: mapped };
  return { ...origin, from: mapped[0] as Point, to: mapped[1] as Point };
}

function bboxOf(s: Shape): Rect {
  switch (s.kind) {
    case 'rect':
    case 'ellipse':
    case 'text':
      return s.rect;
    case 'line':
    case 'arrow':
      return pointsBox([s.from, s.to]);
    case 'path':
      return pointsBox(s.points);
  }
}

const ICONS: Record<Kind, string> = {
  rect: '▭',
  ellipse: '◯',
  line: '╱',
  arrow: '➚',
  path: '〰',
  text: 'T',
};

function shapeFromDrawing(
  d: { start: Point; current: Point; points: Point[] },
  kind: Kind,
  ctx: UiToolContext,
): Shape | null {
  const state = toolState(ctx, createAnnotateState);
  const stroke = { color: state.stroke, width: state.width };
  // A new box is straight on screen: on a stage that shows the image turned
  // by the crop, it gets the rotation that makes it so.
  // Where the options permit no turned shape, the box is along the image axes.
  const turns = (ctx.options<AnnotateOptions>('annotate') ?? ANNOTATE_DEFAULT_OPTIONS).transform;
  const stage = turns ? ctx.stage : { width: ctx.stage.width, height: ctx.stage.height, zoom: 1 };
  const box = (min?: { width: number; height: number }, upright = false) => {
    const { rect, rotation } = dragBox(d.start, d.current, stage, min, upright);
    return { rect, ...(rotation ? { rotation } : {}) };
  };
  const tooSmall =
    Math.abs(d.current[0] - d.start[0]) < 0.005 && Math.abs(d.current[1] - d.start[1]) < 0.005;
  switch (kind) {
    case 'rect':
      return tooSmall
        ? null
        : {
            kind: 'rect',
            ...box(),
            stroke,
            ...(state.fill ? { fill: state.fill } : {}),
          };
    case 'ellipse':
      return tooSmall
        ? null
        : {
            kind: 'ellipse',
            ...box(),
            stroke,
            ...(state.fill ? { fill: state.fill } : {}),
          };
    case 'line':
      return tooSmall ? null : { kind: 'line', from: d.start, to: d.current, stroke };
    case 'arrow':
      return tooSmall ? null : { kind: 'arrow', from: d.start, to: d.current, stroke };
    case 'path':
      return d.points.length < 2 ? null : { kind: 'path', points: d.points, stroke };
    case 'text': {
      const src = ctx.state.source;
      const options = ctx.options<AnnotateOptions>('annotate') ?? ANNOTATE_DEFAULT_OPTIONS;
      const range = options.sizeRange;
      const size = Math.min(
        range.max,
        Math.max(range.min, Math.max(12, Math.round((src?.height ?? 400) / 20))),
      );
      return {
        kind: 'text',
        // Text has a top: it keeps the full angle, so it reads upright.
        ...box({ width: 0.3, height: 0.1 }, true),
        text: options.defaultText || ctx.t('annotate.defaultText'),
        // The first font is the default, as the options document it.
        font: options.fonts[0]?.id ?? 'font.roboto',
        size,
        color: state.stroke,
      };
    }
  }
}

/**
 * The shape moved by `dx`, `dy` in unit space, as one body: the move stops
 * where the shape reaches the edge, so nothing is pinned and nothing changes
 * form. A turned box is bounded by its corners, not by its rect.
 */
function translate(s: Shape, dx: number, dy: number, W: number, H: number): Shape {
  switch (s.kind) {
    case 'rect':
    case 'ellipse':
    case 'text': {
      const box = corners(frameOf(s, W, H)).map((p) => [p[0] / W, p[1] / H] as Point);
      const [moved] = slide(box, dx, dy) as [Point];
      const [first] = box as [Point];
      return {
        ...s,
        rect: { ...s.rect, x: s.rect.x + moved[0] - first[0], y: s.rect.y + moved[1] - first[1] },
      };
    }
    case 'line':
    case 'arrow': {
      const [from, to] = slide([s.from, s.to], dx, dy) as [Point, Point];
      return { ...s, from, to };
    }
    case 'path':
      return { ...s, points: slide(s.points, dx, dy) as Point[] };
  }
}

function preview(s: Shape, W: number, H: number, sw: number): SVGTemplateResult {
  const accent = 'var(--sealpixel-color-accent)';
  switch (s.kind) {
    case 'rect':
    case 'text':
      return svg`<rect x=${s.rect.x * W} y=${s.rect.y * H} width=${s.rect.width * W} height=${s.rect.height * H} transform=${turnOf(s, W, H)} fill="rgba(91,141,239,0.15)" stroke=${accent} stroke-width=${sw} />`;
    case 'ellipse':
      return svg`<ellipse cx=${(s.rect.x + s.rect.width / 2) * W} cy=${(s.rect.y + s.rect.height / 2) * H} rx=${(s.rect.width / 2) * W} ry=${(s.rect.height / 2) * H} transform=${turnOf(s, W, H)} fill="rgba(91,141,239,0.15)" stroke=${accent} stroke-width=${sw} />`;
    case 'line':
    case 'arrow':
      return svg`<line x1=${s.from[0] * W} y1=${s.from[1] * H} x2=${s.to[0] * W} y2=${s.to[1] * H} stroke=${accent} stroke-width=${sw * 2} />`;
    case 'path':
      return svg`<path d=${s.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0] * W} ${p[1] * H}`).join(' ')} fill="none" stroke=${accent} stroke-width=${sw * 2} />`;
  }
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}
function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
