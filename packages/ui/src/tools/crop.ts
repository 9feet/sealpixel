import type { EditLog, Geometry, Rect } from '@sealpixel/core';
import { CROP_DEFAULT_OPTIONS, type CropOptions, ORIGINAL_ASPECT } from '@sealpixel/plugins';
import { html, nothing, svg } from 'lit';
import { icons } from '../icons.js';
import type { UiTool, UiToolContext } from '../tool.js';
import {
  dragRect,
  keyDelta,
  moveRect,
  newFrame,
  orientedAspect,
  pulledAspect,
  type ResizeHandle,
  refitAspect,
  resizeCentred,
  swapOrientation,
} from './crop-drag.js';
import {
  constrainDrag,
  insideImage,
  isStraight,
  largestInside,
  quarterTurn,
  rotatedBox,
  splitDegrees,
  turnAboutFrame,
} from './crop-rotation.js';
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

type Handle = ResizeHandle | 'move';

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

/** Sizes of the gizmo in screen pixels. */
const HANDLE_LENGTH = 27;
const EDGE_HANDLE_LENGTH = 25;
const HANDLE_THICKNESS = 4;
/** How far outside the frame a corner or an edge still takes the pointer. */
const EDGE_REACH = 6;
/** A drag that starts outside the frame, this near to a corner, turns the image. */
const ROTATE_REACH = 100;
/** The distance between the lines of the grid that shows during a turn. */
const TURN_GRID = 50;
/** A press that moves less than this is a click: for a mouse or a pen, and for a finger. */
const CLICK_SLOP = 6;
const TAP_SLOP = 12;
/** Cmd on an Apple system, where Ctrl with a press opens the context menu. Ctrl elsewhere. */
const APPLE = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const modKey = (e: PointerEvent): boolean => (APPLE ? e.metaKey : e.ctrlKey);

/** Two arrows on an arc, white with a dark edge. */
const ROTATE_CURSOR =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24'%3E%3Cpath d='M5 16a8 8 0 0 1 14 0M2 11l3 5 5-2M22 11l-3 5-5-2' fill='none' stroke='black' stroke-width='4' stroke-linecap='round'/%3E%3Cpath d='M5 16a8 8 0 0 1 14 0M2 11l3 5 5-2M22 11l-3 5-5-2' fill='none' stroke='white' stroke-width='1.6' stroke-linecap='round'/%3E%3C/svg%3E\") 12 12, grab";

type Gesture = 'move' | 'resize' | 'new' | 'rotate';

/** Transient tool state, one per editor. */
interface CropState {
  /** A handle drag; `keys` when the keys on a focused handle drive it. */
  drag: {
    handle: Handle;
    start: Rect;
    sx: number;
    sy: number;
    live: Rect | null;
    keys?: boolean;
    /** The ratio of the live rect: a corner drag can turn it from landscape to portrait. */
    aspect: number | null;
  };
  /**
   * The straightening the rotation slider showed last, in degrees. It breaks
   * the tie at exactly ±45°, where the split of the document's rotation into
   * quarter turns and straightening is not unique (see `splitDegrees`).
   */
  shownFine: number;
  /** The pointer gesture in progress: the handles go and a grid shows. */
  gesture: Gesture | null;
  /**
   * A turn in progress, from the slider or from a drag. `frame` is the frame
   * on the preview still on the stage; `rect` is the rect that the turn
   * writes, normalised to the box of the new angle.
   */
  turning: { angle: number; frame: Rect; rect: Rect } | null;
  /**
   * The crop from before a run of turns. A turn shrinks a frame that no
   * longer fits. The next turn starts from this crop again, so a turn back
   * gives the old size back. It holds only while the document still has the
   * crop that the last turn wrote.
   */
  turnBase: { rect: Rect; rotation: number; after: Rect; afterRotation: number } | null;
  /** What a drag from the point under the pointer, outside the frame, does. */
  zone: 'rotate' | 'new';
  /**
   * The ratio that the user typed, for this visit of the page. `open` is true
   * after the user picked the custom entry of the menu.
   */
  custom: { open: boolean; w: number; h: number };
  /** The entry of the ratio menu that the user picked. Two entries can have the same ratio. */
  picked: number | null;
  /** Whether this visit to the tool changed the crop. */
  touched: boolean;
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
    aspect: null,
  },
  shownFine: 0,
  gesture: null,
  turning: null,
  turnBase: null,
  zone: 'new',
  custom: { open: false, w: 3, h: 2 },
  picked: null,
  touched: false,
  drawn: null,
});

const cropDoc = (ctx: UiToolContext): CropDoc =>
  (ctx.document as unknown as { crop: CropDoc }).crop;
/** From the session: `ctx.document` is the snapshot of the render that made `ctx`. */
const sessionDoc = (ctx: UiToolContext): CropDoc =>
  (ctx.session.getDocument() as unknown as { crop: CropDoc }).crop;
const cropOptions = (ctx: UiToolContext): CropOptions =>
  ctx.options<CropOptions>('crop') ?? CROP_DEFAULT_OPTIONS;

/** Writes a crop change of this tool to the log. */
function write(ctx: UiToolContext, op: Parameters<UiToolContext['dispatch']>[0]): void {
  const crop = () => JSON.stringify(sessionDoc(ctx));
  const before = crop();
  ctx.dispatch(op);
  // The plugin can refuse an op, and a visit that changed nothing moves nothing.
  if (crop() !== before) toolState(ctx, createCropState).touched = true;
}

function isFull(r: Rect): boolean {
  return r.x < 1e-9 && r.y < 1e-9 && r.width > 1 - 1e-9 && r.height > 1 - 1e-9;
}

interface Mods {
  shift: boolean;
  alt: boolean;
}

/**
 * Follows one pointer until it is released. Shift and Alt act the moment
 * they change, without a pointer move. Escape ends the gesture as cancelled.
 */
function track(
  e: PointerEvent,
  on: {
    move: (x: number, y: number, mods: Mods) => void;
    end: (cancelled: boolean) => void;
    /** A second finger cancels the gesture, so two fingers can zoom the stage. */
    yieldToSecondTouch?: boolean;
  },
): void {
  let x = e.clientX;
  let y = e.clientY;
  const mods: Mods = { shift: e.shiftKey, alt: e.altKey };
  // A second finger on the stage is not this drag.
  const own = (ev: PointerEvent) => ev.pointerId === e.pointerId;
  const move = (ev: PointerEvent) => {
    if (!own(ev)) return;
    x = ev.clientX;
    y = ev.clientY;
    mods.shift = ev.shiftKey;
    mods.alt = ev.altKey;
    on.move(x, y, mods);
  };
  const key = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') {
      // The key ends the drag and nothing else, so no other listener gets it.
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.type === 'keydown') stop(true);
    } else if (ev.key === 'Shift' || ev.key === 'Alt') {
      // Alt alone opens the menu of the browser on some systems.
      if (ev.key === 'Alt') ev.preventDefault();
      mods.shift = ev.shiftKey;
      mods.alt = ev.altKey;
      on.move(x, y, mods);
    }
  };
  const up = (ev: PointerEvent) => {
    if (own(ev)) stop(false);
  };
  const cancel = (ev: PointerEvent) => {
    if (own(ev)) stop(true);
  };
  // A release outside the window does not reach the page, and neither does
  // one that a context menu takes.
  const blur = () => stop(true);
  const second = (ev: PointerEvent) => {
    if (on.yieldToSecondTouch && ev.pointerType === 'touch' && !own(ev)) stop(true);
  };
  const stop = (cancelled: boolean) => {
    window.removeEventListener('pointerdown', second, true);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('keydown', key, true);
    window.removeEventListener('keyup', key, true);
    window.removeEventListener('blur', blur);
    window.removeEventListener('contextmenu', blur);
    on.end(cancelled);
  };
  if (e.pointerType === 'touch') window.addEventListener('pointerdown', second, true);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('keydown', key, true);
  window.addEventListener('keyup', key, true);
  window.addEventListener('blur', blur);
  window.addEventListener('contextmenu', blur);
}

const stageAspect = (ctx: UiToolContext): number =>
  ctx.stage.width && ctx.stage.height ? ctx.stage.width / ctx.stage.height : 1;

function sameRatio(a: number | null, b: number | null): boolean {
  if (a === null || b === null) return a === b;
  return Math.abs(a - b) < 1e-6;
}

/**
 * True when the menu has a free entry. Such an editor permits every ratio:
 * a custom ratio, and each preset in both orientations.
 */
function anyRatio(options: CropOptions): boolean {
  return options.shape !== 'circle' && options.aspects.some((a) => a.value === null);
}

/** True when this editor permits the ratio in the other orientation too. */
function offersTurned(aspect: number, options: CropOptions, original: number): boolean {
  if (options.shape === 'circle') return false;
  return options.aspects.some((a) => {
    const value = a.value === ORIGINAL_ASPECT ? original : a.value;
    return value === null || Math.abs(value - 1 / aspect) < 1e-6;
  });
}

/** With `forbid`, a rect at an angle shrinks about its centre until it is on the image. */
function onPicture(ctx: UiToolContext, rect: Rect, rotation: number): Rect {
  const src = ctx.state.source;
  return cropOptions(ctx).outside === 'forbid' && src && !isStraight(rotation)
    ? turnAboutFrame(rect, rotation, rotation, src)
    : rect;
}

/** Writes a crop.set. A change of angle keeps the frame drawn until its preview lands. */
function setCrop(ctx: UiToolContext, patch: Record<string, unknown>): void {
  const state = toolState(ctx, createCropState);
  const doc = cropDoc(ctx);
  // Only a new angle gives a new preview, which then takes this frame away.
  if (typeof patch['rotation'] === 'number' && Math.abs(patch['rotation'] - doc.rotation) > 1e-9)
    state.drawn = { rect: doc.rect, geometry: ctx.stage.geometry };
  write(ctx, { type: 'crop.set', id: opId(), ...patch });
}

/** A quarter turn: the frame turns with the image, and so does its ratio where that is permitted. */
function turnQuarter(ctx: UiToolContext, dir: 1 | -1): void {
  const doc = cropDoc(ctx);
  const options = cropOptions(ctx);
  const src = ctx.state.source;
  if (!options.rotation) return;
  const turns =
    doc.aspect !== null && offersTurned(doc.aspect, options, src ? src.width / src.height : 1);
  setCrop(ctx, {
    rotation: doc.rotation + (dir * Math.PI) / 2,
    rect: quarterTurn(doc.rect, dir),
    ...(turns && doc.aspect !== null ? { aspect: 1 / doc.aspect } : {}),
  });
}

/** True when the frame can go from landscape to portrait and back. */
function canSwitchOrientation(ctx: UiToolContext): boolean {
  const doc = cropDoc(ctx);
  const options = cropOptions(ctx);
  const src = ctx.state.source;
  if (options.shape === 'circle' || doc.mask === 'circle') return false;
  if (doc.aspect === null) return anyRatio(options);
  // A square is its own other orientation.
  if (sameRatio(doc.aspect, 1)) return false;
  return offersTurned(doc.aspect, options, src ? src.width / src.height : 1);
}

/** Portrait to landscape and back, about the centre of the frame. */
function switchOrientation(ctx: UiToolContext): void {
  if (!canSwitchOrientation(ctx)) return;
  const doc = cropDoc(ctx);
  const rect = onPicture(ctx, swapOrientation(doc.rect, stageAspect(ctx)), doc.rotation);
  if (nearRect(rect, doc.rect)) return;
  setCrop(ctx, { rect, ...(doc.aspect === null ? {} : { aspect: 1 / doc.aspect }) });
}

/** The crop that a turn starts from: see `turnBase`. */
function turnStart(state: CropState, doc: CropDoc): { rect: Rect; rotation: number } {
  const kept = state.turnBase;
  return kept && nearRect(kept.after, doc.rect) && kept.afterRotation === doc.rotation
    ? { rect: kept.rect, rotation: kept.rotation }
    : { rect: doc.rect, rotation: doc.rotation };
}

/**
 * Shows the image turned to `angle` about the centre of the frame. Nothing
 * reaches the log until `endTurn`.
 */
function turnTo(ctx: UiToolContext, angle: number): void {
  const state = toolState(ctx, createCropState);
  const doc = cropDoc(ctx);
  const src = ctx.state.source;
  const { width: W, height: H } = ctx.stage;
  if (!src || !W || !H) return;
  const base = turnStart(state, doc);
  const rect = turnAboutFrame(
    base.rect,
    base.rotation,
    angle,
    src,
    cropOptions(ctx).outside === 'forbid',
  );
  // The size of the new frame on the preview that is still on the stage.
  const b0 = rotatedBox(src, doc.rotation);
  const b1 = rotatedBox(src, angle);
  const width = (rect.width * b1.width) / b0.width;
  const height = (rect.height * b1.height) / b0.height;
  const cx = doc.rect.x + doc.rect.width / 2;
  const cy = doc.rect.y + doc.rect.height / 2;
  state.turning = {
    angle,
    rect,
    frame: { x: cx - width / 2, y: cy - height / 2, width, height },
  };
  ctx.hint({ rotate: angle - doc.rotation, pivot: { x: cx * W, y: cy * H } });
  ctx.refresh();
}

/** Writes the turn that `turnTo` showed last, or drops it. */
function endTurn(ctx: UiToolContext, cancelled = false): void {
  const state = toolState(ctx, createCropState);
  const doc = cropDoc(ctx);
  const turning = state.turning;
  state.turning = null;
  if (cancelled || !turning || Math.abs(turning.angle - doc.rotation) < 1e-9) {
    ctx.hint(null);
    ctx.refresh();
    return;
  }
  const base = turnStart(state, doc);
  write(ctx, { type: 'crop.set', id: opId(), rotation: turning.angle, rect: turning.rect });
  const now = sessionDoc(ctx);
  // The hint stays until the render with this rotation lands and the stage
  // drops it; clearing it here shows the old picture for the frames in
  // between. A refused turn renders nothing, so it clears.
  if (Math.abs(now.rotation - turning.angle) > 1e-9) ctx.hint(null);
  else {
    // The frame keeps its place on the old preview until the turned one lands.
    state.drawn = { rect: turning.frame, geometry: ctx.stage.geometry };
    state.turnBase = { ...base, after: now.rect, afterRotation: now.rotation };
  }
  ctx.refresh();
}

/**
 * The largest frame in the current ratio. The other orientation of the ratio
 * wins when it gives more and the menu has it.
 */
function maximise(ctx: UiToolContext): void {
  const doc = cropDoc(ctx);
  const src = ctx.state.source;
  if (!src) return;
  const options = cropOptions(ctx);
  const constrain = options.outside === 'forbid';
  const box = rotatedBox(src, doc.rotation);
  const area = (r: Rect) => r.width * box.width * r.height * box.height;
  let aspect = doc.aspect;
  let rect = largestInside(aspect, doc.rotation, src, constrain);
  if (aspect !== null && offersTurned(aspect, options, src.width / src.height)) {
    const turned = largestInside(1 / aspect, doc.rotation, src, constrain);
    if (area(turned) > area(rect) * (1 + 1e-9)) {
      rect = turned;
      aspect = 1 / aspect;
    }
  }
  if (nearRect(rect, doc.rect) && aspect === doc.aspect) return;
  write(ctx, { type: 'crop.set', id: opId(), rect, ...(aspect === doc.aspect ? {} : { aspect }) });
}

export const cropTool: UiTool = {
  id: 'crop',
  icon: icons.crop,
  label: 'tool.crop',
  hotkey: 'KeyC',
  shortcuts: { Enter: (ctx) => ctx.leave(), 'Shift+KeyX': switchOrientation },
  // The whole image stays on the stage for as long as the tool is active, with
  // the mask over what the crop removes. Leaving the tool shows the result.
  activate: (ctx) => {
    toolState(ctx, createCropState).touched = false;
    ctx.clipPreview(null);
    ctx.session.setPreviewTransform(showFullRect);
  },
  deactivate: (ctx) => {
    const state = toolState(ctx, createCropState);
    state.drag.live = null;
    state.drawn = null;
    state.gesture = null;
    state.turning = null;
    // The image becomes the crop now, so ask for it to be seen happening — but
    // only if this visit changed it. Crop is often the tool an editor opens on,
    // and leaving one the user never touched should move nothing.
    if (state.touched) ctx.animateNextView();
    state.touched = false;
    ctx.session.setPreviewTransform(null);
  },
  panel: (ctx: UiToolContext) => {
    const state = toolState(ctx, createCropState);
    const doc = (ctx.document as unknown as { crop: CropDoc }).crop;
    // The slider straightens within ±45°; the quarter turns stay with the
    // ±90° buttons, so the dial's whole width is one quarter of a turn.
    const { quarters, fine } = splitDegrees((doc.rotation * 180) / Math.PI, state.shownFine);
    state.shownFine = fine;
    // A turn by a drag on the stage moves the slider with it.
    const shownFine =
      state.gesture === 'rotate' && state.turning
        ? splitDegrees((state.turning.angle * 180) / Math.PI, fine).fine
        : fine;
    // The angle field follows every turn. The slider follows a turn that is not its own.
    const shownAngle = state.turning
      ? splitDegrees((state.turning.angle * 180) / Math.PI, fine).fine
      : fine;
    const set = (patch: Record<string, unknown>) => setCrop(ctx, patch);
    const src = ctx.state.source;
    const original = src ? src.width / src.height : 1;
    const options = cropOptions(ctx);
    const circle = options.shape === 'circle';
    const sa = stageAspect(ctx);
    const reset = () => {
      state.custom.open = false;
      const identity = { rotation: 0, flipX: false, flipY: false };
      if (circle) {
        // A reset restores a full round crop instead of dropping the mask.
        set({
          ...identity,
          rect: src ? centredSquare(src) : { x: 0, y: 0, width: 1, height: 1 },
          aspect: 1,
          mask: 'circle',
        });
      } else if (options.defaultAspect === null) write(ctx, { type: 'crop.reset', id: opId() });
      else {
        // The state that the load gives: the largest frame of the default ratio.
        const aspect = options.defaultAspect === ORIGINAL_ASPECT ? original : options.defaultAspect;
        set({
          ...identity,
          rect: src ? largestInside(aspect, 0, src) : { x: 0, y: 0, width: 1, height: 1 },
          aspect,
          mask: 'none',
        });
      }
    };
    const aspects = options.aspects.map((a) => ({
      key: a.label,
      value: a.value === ORIGINAL_ASPECT ? original : a.value,
      original: a.value === ORIGINAL_ASPECT,
    }));
    const turns = (value: number) => offersTurned(value, options, original);
    // The entry of the ratio: as it is given, or in the other orientation.
    // The ratio of the source in the other orientation is not the original.
    const shows = (a: (typeof aspects)[number] | undefined): boolean => {
      if (!a) return false;
      if (sameRatio(a.value, doc.aspect)) return true;
      if (a.value === null || doc.aspect === null || a.original) return false;
      return sameRatio(a.value, 1 / doc.aspect) && turns(1 / doc.aspect);
    };
    let selected = state.picked !== null && shows(aspects[state.picked]) ? state.picked : -1;
    if (selected === -1) selected = aspects.findIndex((a) => sameRatio(a.value, doc.aspect));
    if (selected === -1) selected = aspects.findIndex(shows);
    const offersCustom = anyRatio(options);
    const typedRatio = state.custom.w / state.custom.h;
    const typedAsIs = sameRatio(typedRatio, doc.aspect);
    const typedTurned = doc.aspect !== null && sameRatio(1 / typedRatio, doc.aspect);
    const custom =
      offersCustom &&
      doc.aspect !== null &&
      ((state.custom.open && (typedAsIs || typedTurned)) || selected === -1);
    // The two fields give width to height of the frame, also after the frame
    // turned. A ratio that no entry and no typed value gives shows as a ratio to 1.
    const customShown =
      typedAsIs || doc.aspect === null
        ? { w: state.custom.w, h: state.custom.h }
        : typedTurned
          ? { w: state.custom.h, h: state.custom.w }
          : { w: Number(doc.aspect.toFixed(4)), h: 1 };
    // What the gizmo shows now: the fields follow a drag and a turn.
    const shownRect = state.turning?.rect ?? state.drag.live ?? doc.rect;
    const size = cropSize(shownRect, state.turning?.angle ?? doc.rotation, src);
    const portrait = doc.rect.width * sa < doc.rect.height * (1 - 1e-9);
    const applyAspect = (aspect: number) => {
      const rect = onPicture(ctx, refitAspect(doc.rect, aspect, sa), doc.rotation);
      if (sameRatio(aspect, doc.aspect) && nearRect(rect, doc.rect)) return;
      set({ aspect, rect });
    };
    const aspectSelect = html`<select
      data-field="aspect"
      aria-label=${ctx.t('crop.aspect')}
      @change=${(e: Event) => {
        const v = (e.target as HTMLSelectElement).value;
        if (v === 'custom') {
          // The custom ratio starts as the ratio that the frame has.
          const now = cropSize(doc.rect, doc.rotation, src);
          if (now) Object.assign(state.custom, { open: true, w: now.width, h: now.height });
          if (now) applyAspect(now.width / now.height);
          ctx.refresh();
          return;
        }
        state.custom.open = false;
        const index = (e.target as HTMLSelectElement).selectedIndex;
        state.picked = index;
        const value = v === '' ? null : Number(v);
        // The frame keeps its orientation where a free entry permits both.
        // The ratio of the source, and a ratio that the list has in both
        // orientations, are taken as they are written.
        const asWritten =
          value === null ||
          !offersCustom ||
          aspects[index]?.original === true ||
          aspects.some(
            (a) => a.value !== null && !sameRatio(a.value, 1) && sameRatio(a.value, 1 / value),
          );
        if (value === null) set({ aspect: null });
        else if (asWritten) applyAspect(value);
        else applyAspect(portrait ? Math.min(value, 1 / value) : Math.max(value, 1 / value));
        // A ratio that the frame has already writes nothing.
        ctx.refresh();
      }}
    >
      ${aspects.map(
        (a, i) =>
          html`<option value=${a.value === null ? '' : String(a.value)} .selected=${!custom && i === selected}>
            ${a.key.startsWith('crop.') ? ctx.t(a.key) : a.key}
          </option>`,
      )}
      ${
        offersCustom
          ? html`<option value="custom" .selected=${custom}>${ctx.t('crop.aspect.custom')}</option>`
          : nothing
      }
    </select>`;
    /** NaN for an empty field and for text that is no number. */
    const number = (e: Event) => (e.target as HTMLInputElement).valueAsNumber;
    /**
     * Runs the change of a number field. The field then shows the value that
     * the frame has, also when the typed value changed nothing. The template
     * does not write the value on each render, because a render that lands
     * during typing would take the typed digits away.
     */
    const typed = (e: Event, change: () => void) => {
      const input = e.target as HTMLInputElement;
      change();
      ctx.refresh();
      requestAnimationFrame(() => {
        const shown = input.getAttribute('data-shown');
        if (input.isConnected && shown !== null) input.value = shown;
      });
    };
    const setCustom = (patch: { w?: number; h?: number }) => {
      const next = { ...customShown, ...patch };
      if (next.w > 0 && next.h > 0) {
        Object.assign(state.custom, { open: true, w: next.w, h: next.h });
        applyAspect(next.w / next.h);
      }
      // A value that changed nothing goes back to what the frame has.
      ctx.refresh();
    };
    /** A typed size, about the centre. With a ratio the other side follows. Zero gives the largest frame. */
    const setSize = (axis: 'width' | 'height', value: number) => {
      if (!src) return;
      if (Number.isNaN(value)) return;
      if (!(value > 0)) maximise(ctx);
      else {
        const box = rotatedBox(src, doc.rotation);
        let w = axis === 'width' ? value / box.width : doc.rect.width;
        let h = axis === 'height' ? value / box.height : doc.rect.height;
        if (doc.aspect !== null) {
          const ratio = doc.aspect / sa;
          if (axis === 'width') h = w / ratio;
          else w = h * ratio;
        }
        const rect = onPicture(
          ctx,
          resizeCentred(doc.rect, w, h, doc.aspect !== null),
          doc.rotation,
        );
        if (!nearRect(rect, doc.rect)) set({ rect });
      }
      ctx.refresh();
    };
    const setAngle = (degrees: number) => {
      if (Number.isFinite(degrees)) {
        const fineNow = Math.max(-45, Math.min(45, degrees));
        state.shownFine = fineNow;
        turnTo(ctx, ((quarters * 90 + fineNow) * Math.PI) / 180);
        endTurn(ctx);
      }
      ctx.refresh();
    };
    const customFields = html`
      ${
        custom
          ? html`<div class="dims" data-crop-custom>
              <input data-field="ratio-width" type="number" min="0" step="any" aria-label=${ctx.t('crop.aspect.customWidth')} .value=${String(customShown.w)} data-shown=${String(customShown.w)} @change=${(e: Event) => typed(e, () => setCustom({ w: number(e) }))} />
              <span>:</span>
              <input data-field="ratio-height" type="number" min="0" step="any" aria-label=${ctx.t('crop.aspect.customHeight')} .value=${String(customShown.h)} data-shown=${String(customShown.h)} @change=${(e: Event) => typed(e, () => setCustom({ h: number(e) }))} />
            </div>`
          : nothing
      }
    `;
    // The size and the angle as numbers: settings, so they are above the choice row.
    const fields = html`<div class="row compact" data-crop-fields>
      <div class="dims">
        <input data-field="crop-width" type="number" min="0" inputmode="numeric" aria-label=${ctx.t('crop.width')} .value=${String(size?.width ?? '')} data-shown=${String(size?.width ?? '')} @change=${(e: Event) => typed(e, () => setSize('width', number(e)))} />
        <span>×</span>
        <input data-field="crop-height" type="number" min="0" inputmode="numeric" aria-label=${ctx.t('crop.height')} .value=${String(size?.height ?? '')} data-shown=${String(size?.height ?? '')} @change=${(e: Event) => typed(e, () => setSize('height', number(e)))} />
        <span>px</span>
      </div>
      ${
        options.rotation
          ? html`<div class="dims">
              <input data-field="angle" type="number" step="0.01" min="-45" max="45" aria-label=${ctx.t('crop.rotation')} .value=${shownAngle.toFixed(2)} data-shown=${shownAngle.toFixed(2)} @change=${(e: Event) => typed(e, () => setAngle(number(e)))} />
              <span>°</span>
            </div>`
          : nothing
      }
    </div>`;
    return html`
      ${
        options.rotation
          ? html`<sealpixel-slider
        data-param="rotation"
        .label=${ctx.t('crop.rotation')}
        .value=${Number(shownFine.toFixed(2))}
        .min=${-45}
        .max=${45}
        .step=${options.rotationStep}
        .format=${(v: number) => `${v.toFixed(1)}°`}
        @slide=${(e: CustomEvent<number>) => {
          // The image turns about the centre of the frame, and the frame
          // keeps its size. See crop-rotation.ts for why the rect has to move.
          turnTo(ctx, ((quarters * 90 + e.detail) * Math.PI) / 180);
        }}
        @commit=${(e: CustomEvent<number>) => {
          state.shownFine = e.detail;
          turnTo(ctx, ((quarters * 90 + e.detail) * Math.PI) / 180);
          endTurn(ctx);
        }}
      ></sealpixel-slider>`
          : nothing
      }
      ${circle ? nothing : fields}
      <div class="row compact choice">
        <div class="group">
          ${
            options.rotation
              ? html`<sealpixel-button data-action="rotate-left" .label=${'-90°'} @click=${() => turnQuarter(ctx, -1)}>⟲ 90°</sealpixel-button>
          <sealpixel-button data-action="rotate-right" .label=${'+90°'} @click=${() => turnQuarter(ctx, 1)}>⟳ 90°</sealpixel-button>`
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
          canSwitchOrientation(ctx)
            ? html`<sealpixel-button data-action="orientation" .label=${ctx.t('crop.orientation')} @click=${() => switchOrientation(ctx)}>${portrait ? '▯' : '▭'}</sealpixel-button>`
            : nothing
        }
        ${circle ? nothing : customFields}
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
    const { drag } = state;
    const doc = (ctx.document as unknown as { crop: CropDoc }).crop;
    const { width: W, height: H, zoom } = ctx.stage;
    if (state.drawn && state.drawn.geometry !== ctx.stage.geometry) state.drawn = null;
    if (!W || !H) return svg``;
    /** One screen pixel in the units of the overlay. */
    const u = 1 / zoom;
    const r = state.turning?.frame ?? drag.live ?? state.drawn?.rect ?? doc.rect;
    const x = r.x * W;
    const y = r.y * H;
    const w = r.width * W;
    const h = r.height * H;
    const X = x + w;
    const Y = y + h;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const options = ctx.options<CropOptions>('crop') ?? CROP_DEFAULT_OPTIONS;
    const src = ctx.state.source;
    const sa = W / H;
    /** The smallest side of the frame: one screen pixel. */
    const min = { x: u / W, y: u / H };
    const point = (e: { clientX: number; clientY: number }) => {
      const q = ctx.stage.toImage(e.clientX, e.clientY);
      return { x: q.x / W, y: q.y / H };
    };
    /** The rect after a key step on a handle or on the frame. */
    const keyRect = (base: Rect, handle: Handle, dx: number, dy: number) => {
      if (handle === 'move') return moveRect(base, dx, dy);
      const [kx, ky] = keyDelta(handle, dx, dy, doc.aspect, sa);
      return dragRect(base, handle, kx, ky, doc.aspect, sa, { min, turn: false });
    };
    const constrained = (apply: (dx: number, dy: number) => Rect, dx: number, dy: number) =>
      // At an angle the box is larger than the image; `forbid` keeps the
      // frame on the picture.
      options.outside === 'forbid' && doc.rotation !== 0 && src
        ? constrainDrag(apply, dx, dy, doc.rotation, src)
        : apply(dx, dy);
    const circleShape = options.shape === 'circle' || doc.mask === 'circle';
    const canRotate = options.rotation && !!src;
    const mayTurn =
      doc.aspect !== null && offersTurned(doc.aspect, options, src ? src.width / src.height : 1);
    /** True for a point on the picture: with `forbid`, the turned image and not its box. */
    const onImage = (p: { x: number; y: number }) =>
      p.x >= 0 &&
      p.x <= 1 &&
      p.y >= 0 &&
      p.y <= 1 &&
      (options.outside !== 'forbid' ||
        !src ||
        isStraight(doc.rotation) ||
        insideImage({ x: p.x, y: p.y, width: 0, height: 0 }, doc.rotation, src, 0));
    const slop = (e: PointerEvent) => (e.pointerType === 'touch' ? TAP_SLOP : CLICK_SLOP);
    /**
     * Takes a press for a gesture that starts outside the frame. A finger
     * stays visible to the stage: when a second one follows, the gesture
     * stops and the two zoom and move the view. The stage does not move the
     * view with a press that has its default prevented.
     */
    const claim = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') e.stopPropagation();
      e.preventDefault();
    };

    /**
     * A drag turns the image about the centre of the frame. `outside`: a
     * click with no drag gives the largest frame.
     */
    const startRotate = (e: PointerEvent, outside: boolean) => {
      const angleAt = (clientX: number, clientY: number) => {
        const p = ctx.stage.toImage(clientX, clientY);
        return Math.atan2(p.y - cy, p.x - cx);
      };
      let last = angleAt(e.clientX, e.clientY);
      let delta = 0;
      let moved = false;
      state.drawn = null;
      track(e, {
        yieldToSecondTouch: true,
        move: (px, py) => {
          if (!moved && Math.hypot(px - e.clientX, py - e.clientY) < slop(e)) return;
          moved = true;
          state.gesture = 'rotate';
          const now = angleAt(px, py);
          // The short way round, so a drag past half a turn keeps its count.
          delta += Math.atan2(Math.sin(now - last), Math.cos(now - last));
          last = now;
          turnTo(ctx, doc.rotation + delta);
        },
        end: (cancelled) => {
          state.gesture = null;
          if (moved) endTurn(ctx, cancelled);
          else if (outside && !cancelled && onImage(point(e))) maximise(ctx);
          ctx.refresh();
        },
      });
    };

    /**
     * A drag draws a new frame from the point of the press. `outside`: a
     * click with no drag gives the largest frame.
     */
    const startNew = (e: PointerEvent, outside: boolean) => {
      const p = point(e);
      // With `forbid`, a frame cannot start off the turned image. A press
      // beside an image with no angle starts at its edge.
      const draws = !circleShape && (isStraight(doc.rotation) || onImage(p));
      let moved = false;
      state.drawn = null;
      drag.aspect = doc.aspect;
      track(e, {
        yieldToSecondTouch: true,
        move: (px, py) => {
          if (!draws) return;
          if (!moved && Math.hypot(px - e.clientX, py - e.clientY) < slop(e)) return;
          moved = true;
          state.gesture = 'new';
          const q = point({ clientX: px, clientY: py });
          // The direction of the drag gives the orientation of the ratio.
          const aspect =
            doc.aspect !== null && mayTurn
              ? pulledAspect(q.x - p.x, q.y - p.y, doc.aspect, sa)
              : doc.aspect;
          drag.aspect = aspect;
          drag.keys = false;
          drag.live = constrained(
            (dx, dy) => newFrame(p.x, p.y, p.x + dx, p.y + dy, aspect, sa, min),
            q.x - p.x,
            q.y - p.y,
          );
          ctx.refresh();
        },
        end: (cancelled) => {
          const final = drag.live;
          const aspect = drag.aspect;
          drag.live = null;
          state.gesture = null;
          if (!moved) {
            if (outside && !cancelled && onImage(p)) maximise(ctx);
          } else if (!cancelled && final) {
            write(ctx, {
              type: 'crop.set',
              id: opId(),
              rect: final,
              ...(aspect === doc.aspect ? {} : { aspect }),
            });
          }
          ctx.refresh();
        },
      });
    };

    /** Near a corner a drag turns the image. Further away it draws a frame. */
    const zoneAt = (e: { clientX: number; clientY: number }): 'rotate' | 'new' => {
      if (!canRotate) return 'new';
      const p = ctx.stage.toImage(e.clientX, e.clientY);
      const d = Math.min(
        Math.hypot(p.x - x, p.y - y),
        Math.hypot(p.x - X, p.y - y),
        Math.hypot(p.x - x, p.y - Y),
        Math.hypot(p.x - X, p.y - Y),
      );
      return d * zoom < ROTATE_REACH ? 'rotate' : 'new';
    };
    const startOutside = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      // The second finger of two belongs to the stage.
      if (e.pointerType === 'touch' && !e.isPrimary) return;
      claim(e);
      const zone = modKey(e) && canRotate ? 'rotate' : zoneAt(e);
      if (zone === 'rotate') startRotate(e, true);
      // A round crop takes no new frame, but a click still gives the largest.
      else startNew(e, true);
    };
    const hover = (e: PointerEvent) => {
      if (state.gesture) return;
      const zone = zoneAt(e);
      if (zone === state.zone) return;
      state.zone = zone;
      ctx.refresh();
    };

    const start = (handle: Handle) => (e: PointerEvent) => {
      // A press of another mouse button opens a menu, and its release can stay away.
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (modKey(e) && canRotate) {
        e.stopPropagation();
        e.preventDefault();
        startRotate(e, false);
        return;
      }
      // With no crop yet, a drag on the image draws the frame.
      if (handle === 'move' && isFull(doc.rect) && !circleShape) {
        if (e.pointerType === 'touch' && !e.isPrimary) return;
        claim(e);
        startNew(e, false);
        return;
      }
      e.stopPropagation();
      e.preventDefault();
      state.drawn = null;
      const p = point(e);
      drag.handle = handle;
      drag.start = doc.rect;
      drag.sx = p.x;
      drag.sy = p.y;
      drag.live = doc.rect;
      drag.keys = false;
      drag.aspect = doc.aspect;
      state.gesture = handle === 'move' ? 'move' : 'resize';
      ctx.refresh();
      const startRatio = (doc.rect.width * W) / (doc.rect.height * H);
      track(e, {
        move: (px, py, mods) => {
          const q = point({ clientX: px, clientY: py });
          const dx = q.x - drag.sx;
          const dy = q.y - drag.sy;
          if (handle === 'move') {
            drag.live = constrained((ddx, ddy) => moveRect(drag.start, ddx, ddy), dx, dy);
          } else {
            // With no ratio set, Shift holds the ratio that the frame has.
            let aspect = doc.aspect ?? (mods.shift ? startRatio : null);
            if (doc.aspect !== null && mayTurn) {
              aspect = orientedAspect(drag.start, handle, dx, dy, doc.aspect, sa, mods.alt);
              drag.aspect = aspect;
            }
            drag.live = constrained(
              (ddx, ddy) =>
                dragRect(drag.start, handle, ddx, ddy, aspect, sa, { centre: mods.alt, min }),
              dx,
              dy,
            );
          }
          ctx.refresh();
        },
        end: (cancelled) => {
          const final = drag.live;
          const aspect = drag.aspect;
          drag.live = null;
          state.gesture = null;
          if (!cancelled && final && !nearRect(final, doc.rect)) {
            write(ctx, {
              type: 'crop.set',
              id: opId(),
              rect: final,
              ...(aspect === doc.aspect ? {} : { aspect }),
            });
          }
          ctx.refresh();
        },
      });
    };
    // The keys on a focused handle or on the frame drive the same live rect as
    // a pointer drag, and the release writes one crop.set.
    const commitKeys = (target: Element) => {
      if (!drag.keys) return;
      const final = drag.live;
      drag.live = null;
      drag.keys = false;
      if (final && !nearRect(final, doc.rect)) {
        write(ctx, { type: 'crop.set', id: opId(), rect: final });
        const size = cropSize(final, doc.rotation, ctx.state.source);
        if (size) announce(target, ctx.t('stage.size', size));
      }
      ctx.refresh();
    };
    const elementKeysFor = (handle: Handle) =>
      elementKeys(ctx.stage, {
        select: () => {},
        move: (dx, dy) => {
          if (drag.live && !drag.keys) return;
          state.drawn = null;
          const base = drag.live ?? doc.rect;
          drag.keys = true;
          drag.live = constrained((ddx, ddy) => keyRect(base, handle, ddx, ddy), dx, dy);
          ctx.refresh();
        },
        commit: (e) => commitKeys(e.target as Element),
        remove: () => {},
        escape: () => {
          if (!drag.keys) return false;
          drag.live = null;
          drag.keys = false;
          ctx.refresh();
          return true;
        },
      });
    // Enter can be a shortcut of the tool. The handle does not take the key,
    // so the editor still gets it. A held arrow key has not written its crop
    // yet, and the shortcut can leave the tool, so Enter writes it first.
    const keysFor = (handle: Handle) => {
      const keys = elementKeysFor(handle);
      return {
        ...keys,
        keydown: (e: KeyboardEvent) => {
          if (e.key === 'Enter') commitKeys(e.target as Element);
          else keys.keydown(e);
        },
      };
    };
    const frameKeys = keysFor('move');
    // Ellipse hole as two arcs so the evenodd path can carve it out.
    const hole = circleShape
      ? `M${x} ${cy}A${w / 2} ${h / 2} 0 1 0 ${X} ${cy}A${w / 2} ${h / 2} 0 1 0 ${x} ${cy}Z`
      : `M${x} ${y}H${X}V${Y}H${x}Z`;
    // The mask runs over the backdrop around the image too, further than any
    // stage is wide.
    const far = 8192 * u;
    const t = HANDLE_THICKNESS * u;
    const reach = EDGE_REACH * u;
    // A handle sits outside the frame, flush with it. Where the frame is at
    // the edge of the image there is nothing outside, and the handle goes in.
    const flush = 0.5 * u;
    const leftX = x > flush ? x - t : x;
    const rightX = W - X > flush ? X : X - t;
    const topY = y > flush ? y - t : y;
    const bottomY = H - Y > flush ? Y : Y - t;
    const arm = Math.min(HANDLE_LENGTH * u, w / 2, h / 2) + t;
    const bar = EDGE_HANDLE_LENGTH * u;
    // What takes the pointer: a square at each corner and a strip along each
    // edge between them. The corners leave the middle half of a small frame
    // to the edges and to the move.
    const grab = Math.min(HANDLE_LENGTH * u, w / 4, h / 4);
    // How far an edge reaches into the frame. The middle of a small frame
    // stays free, so the frame can still be moved.
    const inX = Math.min(reach, w / 4);
    const inY = Math.min(reach, h / 4);
    const corner = (id: Handle, sx: -1 | 1, sy: -1 | 1) => {
      const vx = sx < 0 ? leftX : rightX;
      const hy = sy < 0 ? topY : bottomY;
      const hx = sx < 0 ? vx : vx + t - arm;
      const vy = sy < 0 ? hy : hy + t - arm;
      const gx = sx < 0 ? x - reach : X - grab;
      const gy = sy < 0 ? y - reach : Y - grab;
      const side = grab + reach;
      return {
        id,
        hit: `M${gx} ${gy}h${side}v${side}h${-side}Z`,
        shape: `M${hx} ${hy}h${arm}v${t}h${-arm}ZM${vx} ${vy}h${t}v${arm}h${-t}Z`,
      };
    };
    const along = w - 2 * grab;
    const down = h - 2 * grab;
    // In the order of a turn round the frame, which is the order of the Tab key.
    const handles: { id: Handle; hit: string; shape: string; edge?: boolean }[] = [
      corner('nw', -1, -1),
      {
        id: 'n',
        edge: true,
        hit: `M${x + grab} ${y - reach}h${along}v${reach + inY}h${-along}Z`,
        shape: `M${cx - bar / 2} ${topY}h${bar}v${t}h${-bar}Z`,
      },
      corner('ne', 1, -1),
      {
        id: 'e',
        edge: true,
        hit: `M${X - inX} ${y + grab}h${inX + reach}v${down}h${-inX - reach}Z`,
        shape: `M${rightX} ${cy - bar / 2}h${t}v${bar}h${-t}Z`,
      },
      corner('se', 1, 1),
      {
        id: 's',
        edge: true,
        hit: `M${x + grab} ${Y - inY}h${along}v${inY + reach}h${-along}Z`,
        shape: `M${cx - bar / 2} ${bottomY}h${bar}v${t}h${-bar}Z`,
      },
      corner('sw', -1, 1),
      {
        id: 'w',
        edge: true,
        hit: `M${x - reach} ${y + grab}h${reach + inX}v${down}h${-reach - inX}Z`,
        shape: `M${leftX} ${cy - bar / 2}h${t}v${bar}h${-t}Z`,
      },
    ];
    // A short edge has no room for a bar between two corners.
    const hasBar = (id: Handle) => (id === 'n' || id === 's' ? w : h) > 3 * bar;

    // The size of the frame in source pixels: the width above it, the height
    // to its left. A label with no room outside goes inside. The whole image
    // needs none.
    const size = cropSize(state.turning?.rect ?? r, state.turning?.angle ?? doc.rotation, src);
    const labels = () => {
      if (!size || (isFull(r) && !state.gesture && !state.turning)) return nothing;
      const boxWidth = (text: string) => Math.max(49, text.length * 6.6 + 14) * u;
      const boxHeight = 19.5 * u;
      const label = (axis: 'width' | 'height', text: string, lx: number, ly: number) => {
        const bw = boxWidth(text);
        return svg`<g data-crop-label=${axis} pointer-events="none">
          <rect x=${lx - bw / 2} y=${ly - boxHeight / 2} width=${bw} height=${boxHeight} rx=${1.5 * u} stroke-width=${u} style="fill:var(--sealpixel-crop-label-bg, #2d2d2d);stroke:var(--sealpixel-crop-label-border, #9ea2a3)" />
          <text x=${lx} y=${ly} text-anchor="middle" dominant-baseline="central" font-size=${11 * u} style="fill:var(--sealpixel-crop-label-fg, #e0924a);font-variant-numeric:tabular-nums">${text}</text>
        </g>`;
      };
      const widthText = `${size.width} px`;
      const heightText = `${size.height} px`;
      const halfW = boxWidth(heightText) / 2;
      const top = y >= 34 * u ? y - 12 * u - boxHeight / 2 : y + 8 * u + boxHeight / 2;
      const left = x >= 2 * halfW + 14 * u ? x - 10 * u - halfW : x + 8 * u + halfW;
      return svg`${label('width', widthText, cx, top)}${label('height', heightText, left, cy)}`;
    };
    const thirds = `M${x + w / 3} ${y}V${Y}M${x + (2 * w) / 3} ${y}V${Y}M${x} ${y + h / 3}H${X}M${x} ${y + (2 * h) / 3}H${X}`;
    // During a turn the image moves and this grid does not: its lines are
    // what a horizon or a wall is put straight against.
    const turnGrid = () => {
      const step = TURN_GRID * u;
      const span = 60 * step;
      let d = '';
      for (let i = -60; i <= 60; i++) {
        d += `M${cx + i * step} ${cy - span}V${cy + span}M${cx - span} ${cy + i * step}H${cx + span}`;
      }
      return svg`<path data-crop-turn-grid d=${d} stroke-width=${u} fill="none" style="stroke:var(--sealpixel-crop-turn-grid, #5fbf55);stroke-opacity:0.7" pointer-events="none" />`;
    };
    const drawsFrame = isFull(doc.rect) && !circleShape;
    // The frame and the handles have no outline of their own: a transparent
    // stroke that the focus style of the stage colours.
    return svg`
      <rect data-interactive data-crop-outside x=${-far} y=${-far} width=${W + 2 * far} height=${H + 2 * far} fill="transparent" style=${`cursor:${state.zone === 'rotate' ? ROTATE_CURSOR : circleShape ? 'default' : 'crosshair'}`} @pointerdown=${startOutside} @pointermove=${hover} />
      <path
        data-crop-scrim
        d=${`M${-far} ${-far}H${W + far}V${H + far}H${-far}Z ${hole}`}
        fill-rule="evenodd"
        style="fill:var(--sealpixel-crop-mask, #000);fill-opacity:var(--sealpixel-crop-mask-opacity, 0.5)"
        pointer-events="none"
      />
      ${circleShape ? svg`<ellipse data-crop-shape="circle" cx=${cx} cy=${cy} rx=${w / 2} ry=${h / 2} fill="none" stroke="white" stroke-width=${1.5 * u} pointer-events="none" />` : nothing}
      <rect data-interactive data-handle="move" tabindex="0" role="button" aria-label=${ctx.t('crop.area')} @focus=${frameKeys.focus} @keydown=${frameKeys.keydown} @keyup=${frameKeys.keyup} @blur=${frameKeys.blur} x=${x} y=${y} width=${w} height=${h} fill="transparent" stroke="transparent" stroke-width=${1.5 * u} style=${`cursor:${drawsFrame ? 'crosshair' : 'move'}`} @pointerdown=${start('move')} />
      ${state.gesture === 'rotate' ? turnGrid() : nothing}
      ${state.gesture && state.gesture !== 'rotate' ? svg`<path data-crop-grid d=${thirds} stroke-width=${u} fill="none" style="stroke:var(--sealpixel-crop-grid, #fff);stroke-opacity:0.9" pointer-events="none" />` : nothing}
      ${handles.map((hd) => {
        const k = keysFor(hd.id);
        return svg`<path data-interactive data-handle=${hd.id} tabindex="0" role="button" aria-label=${ctx.t(`handle.${hd.id}`)} @focus=${k.focus} @keydown=${k.keydown} @keyup=${k.keyup} @blur=${k.blur} d=${hd.hit} fill="transparent" stroke="transparent" stroke-width=${1.5 * u} style=${`cursor:${cursorFor(hd.id)}`} @pointerdown=${start(hd.id)} />`;
      })}
      ${
        state.gesture
          ? nothing
          : svg`<g data-crop-handles pointer-events="none" style="fill:var(--sealpixel-crop-handle, rgba(255, 255, 255, 0.78))">
              ${handles.map((hd) => (hd.edge && !hasBar(hd.id) ? nothing : svg`<path data-crop-handle=${hd.id} d=${hd.shape} />`))}
            </g>`
      }
      ${labels()}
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
    // The render gives at least one pixel on a side.
    width: Math.max(1, Math.round(rect.width * (src.width * cos + src.height * sin))),
    height: Math.max(1, Math.round(rect.height * (src.width * sin + src.height * cos))),
  };
}

/** The same rect but for rounding: a drag back to its start is no change. */
function nearRect(a: Rect, b: Rect): boolean {
  const near = (p: number, q: number) => Math.abs(p - q) < 1e-9;
  return near(a.x, b.x) && near(a.y, b.y) && near(a.width, b.width) && near(a.height, b.height);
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
