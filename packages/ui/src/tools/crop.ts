import type { EditLog, Geometry, Rect } from '@sealpixel/core';
import { CROP_DEFAULT_OPTIONS, type CropOptions, ORIGINAL_ASPECT } from '@sealpixel/plugins';
import { html, nothing, svg } from 'lit';
import { icons } from '../icons.js';
import type { UiTool, UiToolContext } from '../tool.js';
import { constrainDrag, quarterTurn, splitDegrees, straighten } from './crop-rotation.js';
import { opId } from './finetune.js';
import { toolState } from './instance-state.js';
import { announce, elementKeys } from './keys.js';

interface CropDoc {
  mask?: 'none' | 'circle' | undefined;
  rotation: number;
  flipX: boolean;
  flipY: boolean;
  rect: Rect;
  aspect: number | null;
}

type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'move';

/**
 * While the crop tool is active the preview shows the whole rotated image
 * (rect forced to full, resize cleared), and the gizmo draws the crop
 * rectangle on top. A resize with `cover` or `fill` would cut or stretch that
 * image, and the gizmo would map onto a box that is not the one it edits.
 */
function showFullRect(log: EditLog): EditLog {
  return {
    ...log,
    ops: [
      ...log.ops,
      {
        type: 'crop.set',
        id: '__sealpixel_preview_rect__',
        rect: { x: 0, y: 0, width: 1, height: 1 },
        // The gizmo draws the round mask itself; the preview shows the unmasked pixels.
        mask: 'none',
      },
      { type: 'resize.clear', id: '__sealpixel_preview_resize__' },
    ],
  };
}

/**
 * How long the pointer has to be still after a change before the stage shows
 * the result. Long enough never to fire between two drags, short enough that
 * nobody waits for it.
 */
const SETTLE_MS = 500;

/** Transient tool state, one per editor. */
interface CropState {
  /** A handle drag; `keys` when the keys on a focused handle drive it. */
  drag: { handle: Handle; start: Rect; sx: number; sy: number; live: Rect | null; keys?: boolean };
  /**
   * The straightening the rotation slider showed last, in degrees. It breaks
   * the tie at exactly ±45°, where the split of the document's rotation into
   * quarter turns and straightening is not unique (see `splitDegrees`).
   */
  shownFine: number;
  /**
   * The crop is written to the log the moment a handle is released, but the
   * stage keeps showing the whole image, because a corner cannot be pulled
   * outwards through an edge that is off screen. Letting go therefore looks
   * exactly like doing nothing. After the pointer rests, the scrim closes over
   * what the crop removes and the gizmo fades, so what is left on the stage is
   * the picture that will come out. Touching the gizmo brings it all back.
   */
  settle: {
    at: number | null;
    timer: ReturnType<typeof setTimeout> | null;
    /** Whether this visit to the tool actually changed the crop. */
    touched: boolean;
    /**
     * The crop this tool last wrote to the log, or read on activation. The
     * settled view — a clip on the stage and a gizmo faded out — lives here and
     * not in the log, so a crop that changes without passing through this tool
     * has to be noticed. Null while the tool is not active.
     */
    rect: Rect | null;
  };
  /**
   * Between a change of angle and the preview that shows it, the gizmo keeps
   * drawing the rect it drew on the preview still on the stage. The new rect is
   * normalised to another bounding box; drawn on the old preview it would show
   * at the wrong size for those frames and jump back when the render lands.
   * Cleared when a preview with another geometry arrives.
   */
  drawn: { rect: Rect; geometry: Geometry | null } | null;
}

const createCropState = (): CropState => ({
  drag: {
    handle: 'move',
    start: { x: 0, y: 0, width: 1, height: 1 },
    sx: 0,
    sy: 0,
    live: null,
  },
  shownFine: 0,
  settle: {
    at: null,
    timer: null,
    touched: false,
    rect: null,
  },
  drawn: null,
});

/** Records the crop now in the log as the one this tool is showing. */
function markRect(ctx: UiToolContext): void {
  toolState(ctx, createCropState).settle.rect = (
    ctx.session.getDocument() as unknown as { crop: CropDoc }
  ).crop.rect;
}

/** The preview clipped to the crop, in percentages of the canvas box. */
function clipFor(rect: Rect, circle: boolean): string {
  const l = rect.x * 100;
  const t = rect.y * 100;
  const r = (rect.x + rect.width) * 100;
  const b = (rect.y + rect.height) * 100;
  if (circle) {
    return `ellipse(${(rect.width / 2) * 100}% ${(rect.height / 2) * 100}% at ${(rect.x + rect.width / 2) * 100}% ${(rect.y + rect.height / 2) * 100}%)`;
  }
  // A polygon at both ends, so the clip animates; `inset(0)` would not
  // interpolate with it and the reveal would snap.
  return `polygon(${l}% ${t}%, ${r}% ${t}%, ${r}% ${b}%, ${l}% ${b}%)`;
}

const FULL_CLIP = 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)';

function unsettle(ctx: UiToolContext): void {
  const { settle } = toolState(ctx, createCropState);
  if (settle.timer !== null) clearTimeout(settle.timer);
  settle.timer = null;
  if (settle.at !== null) {
    settle.at = null;
    ctx.clipPreview(FULL_CLIP);
    ctx.refresh();
  }
}

function scheduleSettle(ctx: UiToolContext): void {
  const { settle } = toolState(ctx, createCropState);
  if (settle.timer !== null) clearTimeout(settle.timer);
  settle.at = null;
  settle.touched = true;
  settle.timer = setTimeout(() => {
    settle.timer = null;
    settle.at = Date.now();
    // Fresh from the session: `ctx.document` is the snapshot from the render
    // that scheduled this, which is the state from before the commit.
    const doc = (ctx.session.getDocument() as unknown as { crop: CropDoc }).crop;
    const circle =
      (ctx.options<CropOptions>('crop') ?? CROP_DEFAULT_OPTIONS).shape === 'circle' ||
      doc.mask === 'circle';
    ctx.clipPreview(clipFor(doc.rect, circle));
    ctx.refresh();
  }, SETTLE_MS);
}

export const cropTool: UiTool = {
  id: 'crop',
  icon: icons.crop,
  label: 'tool.crop',
  hotkey: 'KeyC',
  shortcuts: { Enter: (ctx) => ctx.leave() },
  activate: (ctx) => {
    const { settle } = toolState(ctx, createCropState);
    unsettle(ctx);
    markRect(ctx);
    settle.touched = false;
    ctx.clipPreview(FULL_CLIP);
    ctx.session.setPreviewTransform(showFullRect);
  },
  deactivate: (ctx) => {
    const state = toolState(ctx, createCropState);
    const { drag, settle } = state;
    drag.live = null;
    state.drawn = null;
    settle.rect = null;
    unsettle(ctx);
    // The next preview is the real crop; nothing left to clip.
    ctx.clipPreview(null);
    // The image becomes the crop now, so ask for it to be seen happening — but
    // only if this visit changed it. Crop is often the tool an editor opens on,
    // and leaving one the user never touched should move nothing.
    if (settle.touched) ctx.animateNextView();
    settle.touched = false;
    ctx.session.setPreviewTransform(null);
  },
  panel: (ctx: UiToolContext) => {
    const state = toolState(ctx, createCropState);
    const doc = (ctx.document as unknown as { crop: CropDoc }).crop;
    // The slider straightens within ±45°; the quarter turns stay with the
    // ±90° buttons, so the dial's whole width is one quarter of a turn.
    const { quarters, fine } = splitDegrees((doc.rotation * 180) / Math.PI, state.shownFine);
    state.shownFine = fine;
    // A rotation, a flip or an aspect ratio is a change like a drag is: it
    // leaves the settled view first, so the surroundings are there to see what
    // swings into the frame, and settles into the result the same way after.
    // Nothing else opens the view for a panel change — the render-time guard
    // compares rectangles, and markRect below keeps this change from ever
    // looking like one; a rotation moves the content inside an unchanged
    // rectangle regardless.
    const set = (patch: Record<string, unknown>) => {
      unsettle(ctx);
      if ('rotation' in patch) state.drawn = { rect: doc.rect, geometry: ctx.stage.geometry };
      ctx.dispatch({ type: 'crop.set', id: opId(), ...patch });
      markRect(ctx);
      scheduleSettle(ctx);
    };
    const src = ctx.state.source;
    const original = src ? src.width / src.height : 1;
    const options = ctx.options<CropOptions>('crop') ?? CROP_DEFAULT_OPTIONS;
    const circle = options.shape === 'circle';
    // In circle mode a reset restores a full round crop instead of dropping the mask.
    const reset = () => {
      unsettle(ctx);
      // Marked after the dispatch below, so the identity crop this writes is
      // not mistaken for one that arrived from an undo.
      const dispatched = ctx.dispatch(
        circle
          ? {
              type: 'crop.set',
              id: opId(),
              rotation: 0,
              flipX: false,
              flipY: false,
              rect: src ? centredSquare(src) : { x: 0, y: 0, width: 1, height: 1 },
              aspect: 1,
              mask: 'circle',
            }
          : { type: 'crop.reset', id: opId() },
      );
      markRect(ctx);
      return dispatched;
    };
    const aspects: { key: string; value: number | null }[] = options.aspects.map((a) => ({
      key: a.label,
      value: a.value === ORIGINAL_ASPECT ? original : a.value,
    }));
    const aspectSelect = html`<select
      data-field="aspect"
      aria-label=${ctx.t('crop.aspect')}
      @change=${(e: Event) => {
        const v = (e.target as HTMLSelectElement).value;
        const aspect = v === '' ? null : Number(v);
        set({ aspect, ...(aspect === null ? {} : { rect: fitAspect(doc.rect, aspect, ctx) }) });
      }}
    >
      ${aspects.map(
        (a) =>
          html`<option value=${a.value === null ? '' : String(a.value)} ?selected=${a.value === doc.aspect || (a.value !== null && doc.aspect !== null && Math.abs(a.value - doc.aspect) < 1e-6)}>
            ${a.key.startsWith('crop.') ? ctx.t(a.key) : a.key}
          </option>`,
      )}
    </select>`;
    return html`
      ${
        options.rotation
          ? html`<sealpixel-slider
        data-param="rotation"
        .label=${ctx.t('crop.rotation')}
        .value=${Number(fine.toFixed(2))}
        .min=${-45}
        .max=${45}
        .step=${options.rotationStep}
        .format=${(v: number) => `${v.toFixed(1)}°`}
        @slide=${(e: CustomEvent<number>) => {
          // The first movement opens the surround; set() only runs on commit,
          // which is after the gesture, and the aiming is what needs the view.
          unsettle(ctx);
          ctx.hint({ rotate: ((e.detail - fine) * Math.PI) / 180 });
        }}
        @commit=${(e: CustomEvent<number>) => {
          state.shownFine = e.detail;
          const rotation = ((quarters * 90 + e.detail) * Math.PI) / 180;
          // The frame stays where it is and keeps its size; the image turns
          // behind it. See crop-rotation.ts for why the rect has to move.
          set({
            rotation,
            rect: src
              ? straighten(doc.rect, doc.rotation, rotation, src, options.outside === 'forbid')
              : doc.rect,
          });
          // The hint stays until the render with this rotation lands and the
          // stage drops it; clearing it here shows the old picture for the
          // frames in between. A refused commit renders nothing, so it clears.
          const now = (ctx.session.getDocument() as unknown as { crop: CropDoc }).crop.rotation;
          if (Math.abs(now - rotation) > 1e-9) ctx.hint(null);
        }}
      ></sealpixel-slider>`
          : nothing
      }
      <div class="row compact choice">
        <div class="group">
          ${
            options.rotation
              ? html`<sealpixel-button data-action="rotate-left" .label=${'-90°'} @click=${() => set({ rotation: doc.rotation - Math.PI / 2, rect: quarterTurn(doc.rect, -1) })}>⟲ 90°</sealpixel-button>
          <sealpixel-button data-action="rotate-right" .label=${'+90°'} @click=${() => set({ rotation: doc.rotation + Math.PI / 2, rect: quarterTurn(doc.rect, 1) })}>⟳ 90°</sealpixel-button>`
              : nothing
          }
          ${
            options.flip
              ? html`<sealpixel-button data-action="flip-x" ?pressed=${doc.flipX} .label=${ctx.t('crop.flipX')} @click=${() => set({ flipX: !doc.flipX })}>⇋</sealpixel-button>
          <sealpixel-button data-action="flip-y" ?pressed=${doc.flipY} .label=${ctx.t('crop.flipY')} @click=${() => set({ flipY: !doc.flipY })}>⇅</sealpixel-button>`
              : nothing
          }
        </div>
        ${circle ? nothing : aspectSelect}
        ${
          options.reset
            ? html`<sealpixel-button variant="ghost" data-action="reset" @click=${reset}>
                ${ctx.t('crop.reset')}
              </sealpixel-button>`
            : nothing
        }
      </div>
    `;
  },
  overlay: (ctx: UiToolContext) => {
    const state = toolState(ctx, createCropState);
    const { drag, settle } = state;
    const doc = (ctx.document as unknown as { crop: CropDoc }).crop;
    // An undo, a redo or a time travel changes the crop without passing through
    // this tool, and the settled view does not follow on its own: the stage
    // would keep the clip of the crop that was just undone, with the gizmo
    // still faded out, so undo would look like it had done nothing at all.
    // Back to adjusting, which is what the user is doing after an undo.
    if (settle.rect && !drag.live && !sameRect(settle.rect, doc.rect)) {
      settle.rect = doc.rect;
      unsettle(ctx);
    }
    const { width: W, height: H, zoom } = ctx.stage;
    if (state.drawn && state.drawn.geometry !== ctx.stage.geometry) state.drawn = null;
    if (!W || !H) return svg``;
    const r = drag.live ?? state.drawn?.rect ?? doc.rect;
    const x = r.x * W;
    const y = r.y * H;
    const w = r.width * W;
    const h = r.height * H;
    const hr = 7 / zoom;
    const sw = 1.5 / zoom;
    const handles: { id: Handle; cx: number; cy: number }[] = [
      { id: 'nw', cx: x, cy: y },
      { id: 'n', cx: x + w / 2, cy: y },
      { id: 'ne', cx: x + w, cy: y },
      { id: 'e', cx: x + w, cy: y + h / 2 },
      { id: 'se', cx: x + w, cy: y + h },
      { id: 's', cx: x + w / 2, cy: y + h },
      { id: 'sw', cx: x, cy: y + h },
      { id: 'w', cx: x, cy: y + h / 2 },
    ];
    const start = (handle: Handle) => (e: PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      unsettle(ctx);
      state.drawn = null;
      const p = ctx.stage.toImage(e.clientX, e.clientY);
      drag.handle = handle;
      drag.start = doc.rect;
      drag.sx = p.x / W;
      drag.sy = p.y / H;
      drag.live = doc.rect;
      drag.keys = false;
      const options = ctx.options<CropOptions>('crop') ?? CROP_DEFAULT_OPTIONS;
      const src = ctx.state.source;
      const move = (ev: PointerEvent) => {
        const q = ctx.stage.toImage(ev.clientX, ev.clientY);
        const apply = (dx: number, dy: number) =>
          applyDrag(drag.start, handle, dx, dy, doc.aspect, W / H);
        const dx = q.x / W - drag.sx;
        const dy = q.y / H - drag.sy;
        // At an angle the box is larger than the image; `forbid` keeps the
        // frame on the picture.
        drag.live =
          options.outside === 'forbid' && doc.rotation !== 0 && src
            ? constrainDrag(apply, dx, dy, doc.rotation, src)
            : apply(dx, dy);
        ctx.refresh();
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        const final = drag.live;
        drag.live = null;
        if (final && !sameRect(final, doc.rect))
          ctx.dispatch({ type: 'crop.set', id: opId(), rect: final });
        markRect(ctx);
        scheduleSettle(ctx);
        ctx.refresh();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    };
    // The keys on a focused handle or on the frame drive the same live rect as
    // a pointer drag, and the release writes one crop.set. The view does not
    // settle afterwards: the focused handle would fade out under the focus.
    const elementKeysFor = (handle: Handle) =>
      elementKeys(ctx.stage, {
        select: () => unsettle(ctx),
        move: (dx, dy) => {
          if (drag.live && !drag.keys) return;
          unsettle(ctx);
          state.drawn = null;
          const base = drag.live ?? doc.rect;
          const options = ctx.options<CropOptions>('crop') ?? CROP_DEFAULT_OPTIONS;
          const src = ctx.state.source;
          const apply = (ddx: number, ddy: number) =>
            applyDrag(base, handle, ddx, ddy, doc.aspect, W / H);
          drag.keys = true;
          drag.live =
            options.outside === 'forbid' && doc.rotation !== 0 && src
              ? constrainDrag(apply, dx, dy, doc.rotation, src)
              : apply(dx, dy);
          ctx.refresh();
        },
        commit: (e) => {
          if (!drag.keys) return;
          const final = drag.live;
          drag.live = null;
          drag.keys = false;
          if (final && !sameRect(final, doc.rect)) {
            ctx.dispatch({ type: 'crop.set', id: opId(), rect: final });
            settle.touched = true;
            const size = cropSize(final, doc.rotation, ctx.state.source);
            if (size) announce(e.target as Element, ctx.t('stage.size', size));
          }
          markRect(ctx);
          ctx.refresh();
        },
        remove: () => {},
        escape: () => {
          if (!drag.keys) return false;
          drag.live = null;
          drag.keys = false;
          ctx.refresh();
          return true;
        },
      });
    // Enter can be a shortcut of the tool. The handle acts on it but does not
    // take it, so the editor still gets the key.
    const keysFor = (handle: Handle) => {
      const keys = elementKeysFor(handle);
      return {
        ...keys,
        keydown: (e: KeyboardEvent) => {
          if (e.key === 'Enter') keys.focus();
          else keys.keydown(e);
        },
      };
    };
    const frameKeys = keysFor('move');
    const circleShape =
      (ctx.options<CropOptions>('crop') ?? CROP_DEFAULT_OPTIONS).shape === 'circle' ||
      doc.mask === 'circle';
    const cx = x + w / 2;
    const cy = y + h / 2;
    // Ellipse hole as two arcs so the evenodd path can carve it out.
    const hole = circleShape
      ? `M${cx - w / 2} ${cy}A${w / 2} ${h / 2} 0 1 0 ${cx + w / 2} ${cy}A${w / 2} ${h / 2} 0 1 0 ${cx - w / 2} ${cy}Z`
      : `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
    // Settled: the preview is clipped to the crop and the gizmo goes, so what is
    // left on the stage is the picture that comes out, with the stage's own
    // backdrop around it rather than a painted stand-in. The scrim is only the
    // dim for adjusting and fades out with the rest.
    //
    // The transitions are inline, and the reduced-motion rule in the shared
    // base still overrides them, which leaves the same state change unanimated.
    const shown = settle.at !== null;
    const ease = 'var(--sealpixel-duration-slow, 320ms) var(--sealpixel-ease-out, ease-out)';
    const gizmo = `transition:opacity ${ease};opacity:${shown ? 0 : 1}`;
    return svg`
      <path
        data-crop-scrim
        d=${`M0 0H${W}V${H}H0Z ${hole}`}
        fill="var(--sealpixel-color-bg, #000)"
        fill-opacity=${shown ? 0 : 0.5}
        fill-rule="evenodd"
        style=${`transition:fill-opacity ${ease}`}
        pointer-events="none"
      />
      ${circleShape ? svg`<ellipse data-crop-shape="circle" cx=${cx} cy=${cy} rx=${w / 2} ry=${h / 2} fill="none" stroke="white" stroke-width=${sw} style=${gizmo} pointer-events="none" />` : nothing}
      <rect data-interactive data-handle="move" tabindex="0" role="button" aria-label=${ctx.t('crop.area')} @focus=${frameKeys.focus} @keydown=${frameKeys.keydown} @keyup=${frameKeys.keyup} @blur=${frameKeys.blur} x=${x} y=${y} width=${w} height=${h} fill="transparent" stroke="white" stroke-width=${sw} style=${`cursor:move;transition:stroke-opacity ${ease};stroke-opacity:${shown ? 0 : 1}`} @pointerdown=${start('move')} />
      <path d=${`M${x + w / 3} ${y}V${y + h}M${x + (2 * w) / 3} ${y}V${y + h}M${x} ${y + h / 3}H${x + w}M${x} ${y + (2 * h) / 3}H${x + w}`} stroke="rgba(255,255,255,0.35)" stroke-width=${sw / 1.5} fill="none" style=${gizmo} pointer-events="none" />
      ${handles.map((hd) => {
        const k = keysFor(hd.id);
        return svg`<circle data-interactive data-handle=${hd.id} tabindex="0" role="button" aria-label=${ctx.t(`handle.${hd.id}`)} @focus=${k.focus} @keydown=${k.keydown} @keyup=${k.keyup} @blur=${k.blur} cx=${hd.cx} cy=${hd.cy} r=${hr} fill="white" stroke="var(--sealpixel-color-accent)" stroke-width=${sw} style=${`cursor:${cursorFor(hd.id)};transition:opacity ${ease};opacity:${shown ? 0 : 1}`} @pointerdown=${start(hd.id)} />`;
      })}
    `;
  },
};

function cursorFor(h: Handle): string {
  return {
    nw: 'nwse-resize',
    se: 'nwse-resize',
    ne: 'nesw-resize',
    sw: 'nesw-resize',
    n: 'ns-resize',
    s: 'ns-resize',
    e: 'ew-resize',
    w: 'ew-resize',
    move: 'move',
  }[h];
}

/**
 * The output size of a crop rect in source pixels: the rect is normalised
 * to the box around the turned source, as in `crop-mask.ts`.
 */
function cropSize(
  rect: Rect,
  rotation: number,
  src: { width: number; height: number } | null | undefined,
): { width: number; height: number } | null {
  if (!src) return null;
  const sin = Math.abs(Math.sin(rotation));
  const cos = Math.abs(Math.cos(rotation));
  return {
    width: Math.round(rect.width * (src.width * cos + src.height * sin)),
    height: Math.round(rect.height * (src.width * sin + src.height * cos)),
  };
}

function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

const MIN = 0.02;

/**
 * Applies a normalised drag delta to `start`. `aspect` is width/height in
 * output pixels; `stageAspect` converts it into normalised units.
 */
export function applyDrag(
  start: Rect,
  handle: Handle,
  dx: number,
  dy: number,
  aspect: number | null,
  stageAspect: number,
): Rect {
  if (handle === 'move') {
    return {
      ...start,
      x: clamp(start.x + dx, 0, 1 - start.width),
      y: clamp(start.y + dy, 0, 1 - start.height),
    };
  }
  let x0 = start.x;
  let y0 = start.y;
  let x1 = start.x + start.width;
  let y1 = start.y + start.height;
  if (handle.includes('w')) x0 = clamp(x0 + dx, 0, x1 - MIN);
  if (handle.includes('e')) x1 = clamp(x1 + dx, x0 + MIN, 1);
  if (handle.includes('n')) y0 = clamp(y0 + dy, 0, y1 - MIN);
  if (handle.includes('s')) y1 = clamp(y1 + dy, y0 + MIN, 1);
  let rect = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  if (aspect !== null) {
    // normalised height for a given normalised width under this aspect
    const ratio = aspect / stageAspect; // width_n / height_n
    const anchorRight = handle.includes('w');
    const anchorBottom = handle.includes('n');
    const horizontal = handle === 'e' || handle === 'w';
    let w = rect.width;
    let h = rect.height;
    if (horizontal || (!['n', 's'].includes(handle) && Math.abs(dx) >= Math.abs(dy))) h = w / ratio;
    else w = h * ratio;
    // keep inside bounds
    if (w > 1) {
      w = 1;
      h = w / ratio;
    }
    if (h > 1) {
      h = 1;
      w = h * ratio;
    }
    const nx = anchorRight ? x1 - w : x0;
    const ny = anchorBottom ? y1 - h : y0;
    rect = { x: clamp(nx, 0, 1 - w), y: clamp(ny, 0, 1 - h), width: w, height: h };
  }
  return rect;
}

function fitAspect(rect: Rect, aspect: number, ctx: UiToolContext): Rect {
  const { width: W, height: H } = ctx.stage;
  const stageAspect = W && H ? W / H : 1;
  return applyDrag({ ...rect }, 'se', 0, 0, aspect, stageAspect);
}

/**
 * The largest centred square in source pixels. The circle reset sets the
 * rotation to 0, so the rect is normalised to the source itself. The crop
 * plugin's initial op writes the same rect.
 */
export function centredSquare(source: { width: number; height: number }): Rect {
  const side = Math.min(source.width, source.height);
  const width = side / source.width;
  const height = side / source.height;
  return { x: (1 - width) / 2, y: (1 - height) / 2, width, height };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
