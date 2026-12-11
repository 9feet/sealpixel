import type { ReactiveController, ReactiveControllerHost } from 'lit';

export interface GestureHandlers {
  /** One pointer moved. `dx`, `dy` in CSS pixels since the last event. */
  drag?: (e: { x: number; y: number; dx: number; dy: number; pointerType: string }) => void;
  dragStart?: (e: { x: number; y: number; target: EventTarget | null }) => void;
  dragEnd?: () => void;
  tap?: (e: { x: number; y: number }) => void;
  /** Two pointers: scale and rotation deltas around the midpoint. */
  pinch?: (e: {
    cx: number;
    cy: number;
    scale: number;
    rotation: number;
    dx: number;
    dy: number;
  }) => void;
  /** Wheel with ctrl/meta, or trackpad pinch. `factor` > 1 zooms in. */
  wheelZoom?: (e: { cx: number; cy: number; factor: number }) => void;
  /** Return `false` to leave the event to the page (it scrolls instead of the stage). */
  wheelPan?: (e: { dx: number; dy: number }) => boolean | undefined;
}

interface P {
  x: number;
  y: number;
}

/**
 * Pointer Events only. Recognises drag, tap, two-finger pinch/rotate/pan and
 * wheel gestures. Works the same for mouse, touch and pen.
 */
export class GestureController implements ReactiveController {
  private pointers = new Map<number, P>();
  private last: P | null = null;
  private moved = false;
  /**
   * An element under the pointer took the press for a gesture of its own and
   * let the event through: it called `preventDefault`. The pointer then gives
   * no drag and no tap. A second pointer ends the claim, so two fingers pinch.
   */
  private claimed = false;
  private pinchPrev: { dist: number; angle: number; cx: number; cy: number } | null = null;
  /** The element the listeners are on, while the host is connected. */
  private element: HTMLElement | null = null;
  /** The element given to `attach`, kept across a disconnection. */
  private target: HTMLElement | null = null;

  constructor(
    host: ReactiveControllerHost,
    private handlers: GestureHandlers,
  ) {
    host.addController(this);
  }

  attach(element: HTMLElement): void {
    this.target = element;
    this.listen(element);
  }

  detach(): void {
    this.unlisten();
    this.target = null;
  }

  private listen(element: HTMLElement): void {
    if (this.element === element) return;
    this.unlisten();
    this.element = element;
    element.style.touchAction = 'none';
    element.addEventListener('pointerdown', this.onDown);
    element.addEventListener('pointermove', this.onMove);
    element.addEventListener('pointerup', this.onUp);
    element.addEventListener('pointercancel', this.onUp);
    element.addEventListener('wheel', this.onWheel, { passive: false });
  }

  private unlisten(): void {
    const el = this.element;
    if (!el) return;
    el.removeEventListener('pointerdown', this.onDown);
    el.removeEventListener('pointermove', this.onMove);
    el.removeEventListener('pointerup', this.onUp);
    el.removeEventListener('pointercancel', this.onUp);
    el.removeEventListener('wheel', this.onWheel);
    this.element = null;
    this.pointers.clear();
    this.last = null;
    this.pinchPrev = null;
  }

  // A host that moves in the DOM disconnects and connects again, and its
  // rendered children stay the same nodes. The listeners go with the
  // disconnection, so the connection has to put them back on the same element.
  hostConnected(): void {
    if (this.target) this.listen(this.target);
  }
  hostDisconnected(): void {
    this.unlisten();
  }

  private local(e: PointerEvent | WheelEvent): P {
    const r = (this.element as HTMLElement).getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    (this.element as HTMLElement).setPointerCapture(e.pointerId);
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);
    if (this.pointers.size === 1) {
      this.last = p;
      this.moved = false;
      this.claimed = e.defaultPrevented;
      if (this.claimed) return;
      this.handlers.dragStart?.({ ...p, target: e.target });
    } else if (this.pointers.size === 2) {
      this.claimed = false;
      this.pinchPrev = this.pinchState();
    }
  };

  private onMove = (e: PointerEvent) => {
    if (!this.pointers.has(e.pointerId)) return;
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);
    if (this.pointers.size === 1 && this.last) {
      const dx = p.x - this.last.x;
      const dy = p.y - this.last.y;
      if (Math.abs(dx) + Math.abs(dy) > 0) this.moved = true;
      this.last = p;
      if (this.claimed) return;
      this.handlers.drag?.({ ...p, dx, dy, pointerType: e.pointerType });
    } else if (this.pointers.size === 2 && this.pinchPrev) {
      const now = this.pinchState();
      this.handlers.pinch?.({
        cx: now.cx,
        cy: now.cy,
        scale: this.pinchPrev.dist === 0 ? 1 : now.dist / this.pinchPrev.dist,
        rotation: now.angle - this.pinchPrev.angle,
        dx: now.cx - this.pinchPrev.cx,
        dy: now.cy - this.pinchPrev.cy,
      });
      this.pinchPrev = now;
    }
  };

  private onUp = (e: PointerEvent) => {
    if (!this.pointers.has(e.pointerId)) return;
    const wasSingle = this.pointers.size === 1;
    this.pointers.delete(e.pointerId);
    if (wasSingle) {
      if (!this.claimed) {
        if (!this.moved) this.handlers.tap?.(this.local(e));
        this.handlers.dragEnd?.();
      }
      this.claimed = false;
      this.last = null;
    }
    if (this.pointers.size < 2) this.pinchPrev = null;
    if (this.pointers.size === 1) {
      this.last = [...this.pointers.values()][0] ?? null;
    }
  };

  private onWheel = (e: WheelEvent) => {
    const p = this.local(e);
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      this.handlers.wheelZoom?.({ cx: p.x, cy: p.y, factor: Math.exp(-e.deltaY * 0.01) });
    } else if (this.handlers.wheelPan) {
      if (this.handlers.wheelPan({ dx: -e.deltaX, dy: -e.deltaY }) !== false) e.preventDefault();
    }
  };

  private pinchState() {
    const [a, b] = [...this.pointers.values()] as [P, P];
    return {
      dist: Math.hypot(b.x - a.x, b.y - a.y),
      angle: Math.atan2(b.y - a.y, b.x - a.x),
      cx: (a.x + b.x) / 2,
      cy: (a.y + b.y) / 2,
    };
  }
}
