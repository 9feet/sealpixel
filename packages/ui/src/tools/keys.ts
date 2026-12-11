import { ref } from 'lit/directives/ref.js';

/** The part of the stage a keyboard move needs: size in preview pixels and the screen zoom. */
export interface KeyStage {
  width: number;
  height: number;
  zoom: number;
  /** A vector on the screen as the vector it is in the preview; see `StageInfo`. */
  vector?: (dx: number, dy: number) => [number, number];
}

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * One screen pixel, ten with Shift, as a delta in the unit space of the
 * stage; null for any other key or an empty stage. A screen pixel is what the
 * user sees move, so the step stays visible at every zoom.
 */
export function nudgeDelta(key: string, shift: boolean, stage: KeyStage): [number, number] | null {
  const dir = ARROWS[key];
  if (!dir || !stage.width || !stage.height || !stage.zoom) return null;
  const px = shift ? 10 : 1;
  // The move follows the screen, also when the stage shows the preview turned.
  const [x, y] = stage.vector ? stage.vector(dir[0], dir[1]) : dir;
  return [(x * px) / (stage.zoom * stage.width), (y * px) / (stage.zoom * stage.height)];
}

export interface ElementKeyActions {
  /** Focus, Enter and Space. */
  select: () => void;
  /** Every arrow keydown, repeats included. */
  move: (dx: number, dy: number) => void;
  /** An arrow keyup, and blur: the keyup is lost when focus leaves mid-hold. `e` is that event. */
  commit: (e: Event) => void;
  /** Delete and Backspace. `el` is the element, so focus can move on before it goes. */
  remove: (el: Element) => void;
  /** Escape. True when it deselected or cancelled something, so the key is consumed. */
  escape: () => boolean;
}

/**
 * Listeners for one focusable element in a tool overlay. The element itself
 * listens, so a key means this element only while it has focus: arrows on a
 * toolbar button still switch tools, Backspace in a text field still edits
 * text, and Cmd/Ctrl+Z still bubbles to the editor.
 */
export function elementKeys(stage: KeyStage, a: ElementKeyActions) {
  return {
    keydown: (e: KeyboardEvent) => {
      // Alt, Ctrl and Meta belong to the browser, the OS and screen readers;
      // Cmd/Ctrl+Z bubbles on to the editor.
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const delta = nudgeDelta(e.key, e.shiftKey, stage);
      if (delta) {
        e.preventDefault();
        a.move(delta[0], delta[1]);
        return;
      }
      if (e.repeat) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        a.remove(e.currentTarget as Element);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        a.select();
      } else if (e.key === 'Escape' && a.escape()) {
        e.stopPropagation();
      }
    },
    keyup: (e: KeyboardEvent) => {
      if (e.key in ARROWS) a.commit(e);
    },
    blur: (e: FocusEvent) => a.commit(e),
    focus: () => a.select(),
  };
}

/**
 * A `ref` that focuses the element on the render where `pending.focusPending`
 * is its id, then clears the flag. A tool sets the flag when it adds an
 * element or hands the selection on after a deletion, so the keys work on the
 * element the user just made or is now looking at. A new element is still in
 * Lit's fragment when the ref runs, so its focus waits for the commit.
 *
 * The ref also catches the element leaving while it has focus: an undo, a
 * pointer press on the trash button or a tool switch. Lit calls the callback
 * with `undefined` before it removes the node, and also when it merely swaps
 * the callback on a re-render, so the check waits a microtask: a removed
 * element has left the DOM by then and focus has fallen to the body, a kept
 * one is still connected.
 */
export function focusWhen(
  pending: { focusPending: string | null },
  id: string,
): ReturnType<typeof ref> {
  let seen: Element | undefined;
  return ref((el) => {
    if (!el) {
      const gone = seen;
      seen = undefined;
      const host = gone && tabHost(gone);
      if (!host) return;
      queueMicrotask(() => {
        if (!gone.isConnected && document.activeElement === document.body) {
          host.focus({ preventScroll: true });
        }
      });
      return;
    }
    seen = el;
    if (pending.focusPending !== id) return;
    pending.focusPending = null;
    const focus = () => (el as HTMLElement).focus({ preventScroll: true });
    if (el.isConnected) focus();
    else queueMicrotask(focus);
  });
}

/** The nearest shadow host that carries a `tabindex`: the editor. */
function tabHost(el: Element): HTMLElement | null {
  let root = el.getRootNode();
  while (root instanceof ShadowRoot) {
    const host = root.host;
    if (host.hasAttribute('tabindex')) return host as HTMLElement;
    root = host.getRootNode();
  }
  return null;
}

/**
 * Focuses the editor. Used before a focused button leaves the DOM, so Tab
 * continues inside the editor instead of from the top of the page.
 */
export function focusEditor(el: Element): void {
  tabHost(el)?.focus({ preventScroll: true });
}

export interface SliderKeyRange {
  min: number;
  max: number;
  /** An arrow key. */
  step: number;
  /** Shift with an arrow key, PageUp and PageDown. */
  largeStep: number;
}

export interface SliderKeyActions {
  /** Every value keydown, repeats included. `next` maps the current value to the new one, already clamped. */
  set: (next: (value: number) => number) => void;
  /** The keyup of a value key, and blur. `e` is that event. */
  commit: (e: Event) => void;
  /** Escape. True when it cancelled something, so the key is consumed. */
  escape: () => boolean;
}

const SLIDER_KEYS = new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
]);

/**
 * Listeners for an element with `role="slider"` in a tool overlay, with the
 * keys the ARIA slider pattern asks for: Right and Up increase, Left and Down
 * decrease, PageUp and PageDown take a large step, Home and End go to the
 * minimum and the maximum. A held key changes the preview, the release
 * commits, as `elementKeys` does for a move.
 */
export function sliderKeys(range: SliderKeyRange, a: SliderKeyActions) {
  const clampTo = (v: number) => Math.min(range.max, Math.max(range.min, v));
  return {
    keydown: (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const step = e.shiftKey ? range.largeStep : range.step;
      let next: ((v: number) => number) | null = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = (v) => v + step;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = (v) => v - step;
      else if (e.key === 'PageUp') next = (v) => v + range.largeStep;
      else if (e.key === 'PageDown') next = (v) => v - range.largeStep;
      else if (e.key === 'Home') next = () => range.min;
      else if (e.key === 'End') next = () => range.max;
      if (next) {
        e.preventDefault();
        const to = next;
        a.set((v) => clampTo(to(v)));
      } else if (e.key === 'Escape' && a.escape()) {
        e.stopPropagation();
      }
    },
    keyup: (e: KeyboardEvent) => {
      if (SLIDER_KEYS.has(e.key)) a.commit(e);
    },
    blur: (e: FocusEvent) => a.commit(e),
  };
}

/**
 * Writes `text` to the editor's `aria-live` status, so a screen reader says
 * what a key on the stage did. `el` is any element inside the editor.
 */
export function announce(el: Element, text: string): void {
  const live = tabHost(el)?.shadowRoot?.querySelector('#live');
  if (live) live.textContent = text;
}

/**
 * Where a shape added from the keyboard goes, in unit space: a square on
 * screen, centred on the part of the image that is in view and inside
 * `keep`, with a side of a quarter of that part's shorter side. `view` and
 * `keep` are in preview pixels; null means no limit.
 */
export function newShapeBox(
  W: number,
  H: number,
  view: { x0: number; y0: number; x1: number; y1: number } | null,
  keep: { x: number; y: number; width: number; height: number } | null,
): { x: number; y: number; width: number; height: number } {
  let x0 = 0;
  let y0 = 0;
  let x1 = W;
  let y1 = H;
  for (const r of [
    view,
    keep && { x0: keep.x, y0: keep.y, x1: keep.x + keep.width, y1: keep.y + keep.height },
  ]) {
    if (!r) continue;
    const nx0 = Math.max(x0, r.x0);
    const ny0 = Math.max(y0, r.y0);
    const nx1 = Math.min(x1, r.x1);
    const ny1 = Math.min(y1, r.y1);
    // A limit that leaves nothing is ignored: the shape still lands on the image.
    if (nx1 - nx0 < 1 || ny1 - ny0 < 1) continue;
    [x0, y0, x1, y1] = [nx0, ny0, nx1, ny1];
  }
  const side = Math.min(x1 - x0, y1 - y0) / 4;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  return { x: (cx - side / 2) / W, y: (cy - side / 2) / H, width: side / W, height: side / H };
}

type UnitPoint = readonly [number, number];
interface UnitRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The box that a drag from `a` to `b` gives, in unit space: its sides are
 * along the screen axes and `a` and `b` are opposite corners. On a stage that
 * shows the preview turned, the box has the rotation that makes it straight
 * on screen. A box has no rotation after a quarter turn or a flip of the
 * stage: its sides change places. `upright` is for a box with content that
 * has a top, such as text: it keeps the full angle. `min` is a least size in
 * unit space: the box then grows to the right and down on screen.
 *
 * The rect stays in the unit range, as the edit log needs it. Near an edge of
 * the image, a turned box moves in.
 */
export function dragBox(
  a: UnitPoint,
  b: UnitPoint,
  stage: KeyStage & { axis?: number },
  min: { width: number; height: number } = { width: 0, height: 0 },
  upright = false,
): { rect: UnitRect; rotation: number } {
  const W = stage.width;
  const H = stage.height;
  const e1 = stage.vector?.(1, 0) ?? [1, 0];
  const e2 = stage.vector?.(0, 1) ?? [0, 1];
  const straight = e1[0] === 1 && e1[1] === 0 && e2[0] === 0 && e2[1] === 1;
  if (straight || !W || !H) {
    return {
      rect: {
        x: Math.min(a[0], b[0]),
        y: Math.min(a[1], b[1]),
        width: Math.max(Math.abs(b[0] - a[0]), min.width),
        height: Math.max(Math.abs(b[1] - a[1]), min.height),
      },
      rotation: 0,
    };
  }
  // The two points along the screen axes, in preview pixels.
  const along = (p: UnitPoint, e: readonly [number, number]) => p[0] * W * e[0] + p[1] * H * e[1];
  const u0 = Math.min(along(a, e1), along(b, e1));
  const v0 = Math.min(along(a, e2), along(b, e2));
  let w = Math.max(Math.abs(along(b, e1) - along(a, e1)), min.width * W);
  let h = Math.max(Math.abs(along(b, e2) - along(a, e2)), min.height * H);
  const cx = (u0 + w / 2) * e1[0] + (v0 + h / 2) * e2[0];
  const cy = (u0 + w / 2) * e1[1] + (v0 + h / 2) * e2[1];
  // The angle of the box, between -180 and 180 degrees.
  let rotation = Math.atan2(e1[1], e1[0]);
  if (!upright) {
    // A box is the same after a half turn.
    if (rotation > Math.PI / 2) rotation -= Math.PI;
    else if (rotation <= -Math.PI / 2) rotation += Math.PI;
    // A quarter turn is a box with its sides the other way.
    if (Math.abs(Math.abs(rotation) - Math.PI / 2) < 1e-9) {
      [w, h] = [h, w];
      rotation = 0;
    }
  }
  if (Math.abs(rotation) < 1e-9) rotation = 0;
  const width = Math.min(w / W, 1);
  const height = Math.min(h / H, 1);
  const inRange = (v: number, size: number) => Math.min(Math.max(v, 0), 1 - size);
  return {
    rect: {
      x: inRange(cx / W - width / 2, width),
      y: inRange(cy / H - height / 2, height),
      width,
      height,
    },
    rotation,
  };
}

/**
 * The two corners of `box` that are top left and bottom right on screen, for
 * a box that is square in preview pixels. `dragBox` gives the box back, with
 * the rotation of the stage.
 */
export function screenCorners(
  box: UnitRect,
  stage: KeyStage,
): [[number, number], [number, number]] {
  const e1 = stage.vector?.(1, 0) ?? [1, 0];
  const e2 = stage.vector?.(0, 1) ?? [0, 1];
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const dx = ((e1[0] + e2[0]) * box.width) / 2;
  const dy = ((e1[1] + e2[1]) * box.height) / 2;
  return [
    [cx - dx, cy - dy],
    [cx + dx, cy + dy],
  ];
}

/**
 * The part of the preview that is on screen, in preview pixels: the box of
 * the stage element that holds `el`, mapped through `toImage`.
 */
export function viewOf(
  el: Element,
  toImage: (x: number, y: number) => { x: number; y: number },
): { x0: number; y0: number; x1: number; y1: number } | null {
  const root = el.getRootNode();
  if (!(root instanceof ShadowRoot)) return null;
  const r = root.host.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  // The middle of the stage with half of its shorter side to each side. On
  // a stage that shows the preview turned, the box of the stage in preview
  // pixels is not the part in view, but this square is inside it at any angle.
  const half = Math.min(r.width, r.height) / 2;
  const cx = (r.left + r.right) / 2;
  const cy = (r.top + r.bottom) / 2;
  const a = toImage(cx - half, cy - half);
  const b = toImage(cx + half, cy + half);
  const c = toImage(cx, cy);
  // The square in preview pixels has the side `diagonal / √2`. The straight
  // square inside it at any angle has that side divided by √2.
  const side = Math.hypot(b.x - a.x, b.y - a.y) / 4;
  const turned = Math.abs(Math.abs(b.x - a.x) - Math.abs(b.y - a.y)) > 1e-6;
  if (turned) return { x0: c.x - side, y0: c.y - side, x1: c.x + side, y1: c.y + side };
  const p = toImage(r.left, r.top);
  const q = toImage(r.right, r.bottom);
  return {
    x0: Math.min(p.x, q.x),
    y0: Math.min(p.y, q.y),
    x1: Math.max(p.x, q.x),
    y1: Math.max(p.y, q.y),
  };
}

/** Eight points on the ellipse inside `box`: the freeform shape a key adds. Unit space. */
export function octagonIn(box: {
  x: number;
  y: number;
  width: number;
  height: number;
}): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) * Math.PI) / 4;
    out.push([
      box.x + (box.width / 2) * (1 + Math.cos(a)),
      box.y + (box.height / 2) * (1 + Math.sin(a)),
    ]);
  }
  return out;
}

/**
 * The angle a turn slider showed last, for one element. The log does not
 * keep this angle: a freeform path has no angle at all, and a redact rect
 * turned by a quarter is stored unturned with its sides swapped. The tool
 * keeps it, together with the element as it was then (`of`, as JSON).
 */
export interface KeptAngle {
  id: string;
  degrees: number;
  of: string;
}

/**
 * The value of a turn slider in degrees: the kept angle while it belongs to
 * this element and the element did not change since, otherwise `fallback`,
 * the angle of the element's frame.
 */
export function sliderAngle(
  kept: KeptAngle | null,
  id: string,
  element: unknown,
  fallback: number,
): number {
  return kept && kept.id === id && kept.of === JSON.stringify(element) ? kept.degrees : fallback;
}
