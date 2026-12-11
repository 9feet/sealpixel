import type { Geometry, PreviewState } from '@sealpixel/core';
import { css, html, LitElement, type TemplateResult } from 'lit';
import { GestureController } from '../controllers/gesture-controller.js';
import { base } from '../theme.js';
import {
  type Affine,
  apply,
  compose,
  invert,
  previewToSource,
  sameAffine,
  scaleOf,
  type ViewTurn,
  viewTurn,
} from '../view-mapping.js';

type Translate = (key: string, params?: Record<string, string | number>) => string;
const DOUBLE_TAP_MS = 350;
const DOUBLE_TAP_PX = 24;

/**
 * Shows the preview on a canvas, fitted and zoomable, with an SVG overlay in
 * image pixel coordinates for tool gizmos. Tier-A hints (CSS filter and
 * transform) are applied to the canvas until the next preview arrives.
 */
export class SealpixelStage extends LitElement {
  static override styles = [
    base,
    css`
      :host {
        display: block;
        position: relative;
        overflow: hidden;
        background-color: var(--sealpixel-color-bg);
        background-image:
          linear-gradient(45deg, var(--sealpixel-stage-checker-a) 25%, transparent 25%),
          linear-gradient(-45deg, var(--sealpixel-stage-checker-a) 25%, transparent 25%),
          linear-gradient(45deg, transparent 75%, var(--sealpixel-stage-checker-a) 75%),
          linear-gradient(-45deg, transparent 75%, var(--sealpixel-stage-checker-a) 75%);
        background-size: 16px 16px;
        background-position: 0 0, 0 8px, 8px -8px, -8px 0;
        touch-action: none;
        user-select: none;
      }
      /*
       * The first preview fades in over the checker instead of cutting in:
       * the image arrives, it does not pop. Later previews draw straight onto
       * the canvas, so only the first one is a reveal. The fade sits on the
       * viewport, so the content's own transition stays the glide and nothing
       * else.
       */
      .viewport {
        position: absolute;
        inset: 0;
        opacity: 0;
        transition: opacity var(--sealpixel-duration-slow) var(--sealpixel-ease-out);
      }
      .viewport.revealed {
        opacity: 1;
      }
      .content {
        position: absolute;
        left: 0;
        top: 0;
        transform-origin: 0 0;
        will-change: transform;
      }
      /*
       * Only a view the user did not drag glides: a fit, a double tap, a
       * re-anchor after the geometry changed. A pinch, a wheel and a drag must
       * track the pointer exactly, so they clear the class in the same update
       * that writes the new transform and the image never lags behind a finger.
       */
      .content.glide {
        transition: transform var(--sealpixel-duration-slow) var(--sealpixel-ease-out);
      }
      /* The turn that gives the preview the orientation of the output. */
      .turned {
        position: relative;
        transform-origin: 0 0;
      }
      canvas {
        display: block;
        image-rendering: auto;
        transform-origin: 50% 50%;
        box-shadow: var(--sealpixel-shadow, none);
        transition: clip-path var(--sealpixel-duration-slow) var(--sealpixel-ease-out);
      }
      /*
       * A rotation hint eases into its angle, so a key press or a drag turns
       * the picture instead of snapping it. The transition lives on the class
       * and the class leaves with the hint: the rendered turn then lands in
       * one step on top of the hint, and the canvas never swings back to zero.
       */
      canvas.turning {
        transition:
          clip-path var(--sealpixel-duration-slow) var(--sealpixel-ease-out),
          transform var(--sealpixel-duration) var(--sealpixel-ease-out);
      }
      svg.overlay {
        position: absolute;
        left: 0;
        top: 0;
        overflow: visible;
        pointer-events: none;
      }
      svg.overlay [data-interactive] {
        pointer-events: all;
      }
      svg.overlay.inert [data-interactive] {
        pointer-events: none;
      }
      /* The outline from the base styles scales with the zoom on an SVG shape
         and frames its bounding box, not the shape. The stroke stays put and
         every engine paints it. A handle is a <g>: its circle carries the stroke.
         The outline goes on every focus, not only a visible one: Chromium draws
         its own ring when a tool moves the focus to a shape it just drew. */
      svg.overlay [tabindex]:focus {
        outline: none;
      }
      svg.overlay [tabindex]:focus-visible {
        stroke: var(--sealpixel-color-focus);
      }
      svg.overlay g[tabindex]:focus-visible > circle {
        stroke: var(--sealpixel-color-focus);
      }
      .status {
        position: absolute;
        right: var(--sealpixel-space);
        bottom: var(--sealpixel-space);
        padding: 3px 9px;
        border: 0;
        border-radius: 999px;
        background: color-mix(in srgb, var(--sealpixel-color-surface) 85%, transparent);
        color: var(--sealpixel-color-fg-muted);
        font: inherit;
        font-size: calc(var(--sealpixel-font-size) * 12 / 14);
        font-variant-numeric: tabular-nums;
        backdrop-filter: blur(6px);
        cursor: pointer;
        transition:
          color var(--sealpixel-transition),
          background var(--sealpixel-transition),
          opacity var(--sealpixel-duration) var(--sealpixel-ease);
      }
      /* Fitted means the button does nothing; it fades back rather than vanishing. */
      .status:disabled {
        cursor: default;
        opacity: 0.55;
      }
      .status:not(:disabled):hover {
        color: var(--sealpixel-color-fg);
        background: color-mix(in srgb, var(--sealpixel-color-surface) 96%, transparent);
      }
      .status:focus-visible {
        outline: 2px solid var(--sealpixel-color-focus);
        outline-offset: 2px;
      }
      /*
       * A full render is in flight. The dot breathes instead of sitting still,
       * because a static dot is read as part of the image. It starts at the
       * resting opacity, so a render that finishes within one frame does not
       * flash.
       */
      .pending {
        position: absolute;
        left: var(--sealpixel-space);
        top: var(--sealpixel-space);
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--sealpixel-color-accent);
        opacity: 0.8;
        animation: sealpixel-pending 1.4s var(--sealpixel-ease) infinite;
      }
      @keyframes sealpixel-pending {
        50% {
          opacity: 0.25;
          transform: scale(0.7);
        }
      }
    `,
  ];

  static override properties = {
    preview: { attribute: false },
    pending: { type: Boolean },
    overlay: { attribute: false },
    overlayInert: { type: Boolean },
    hintFilter: { attribute: false },
    hintTransform: { attribute: false },
    hintRotate: { attribute: false },
    hintPivot: { attribute: false },
    clip: { attribute: false },
    zoom: { type: Number },
    panEnabled: { type: Boolean },
    t: { attribute: false },
    revealed: { type: Boolean, state: true },
  };

  declare preview: PreviewState | null;
  declare pending: boolean;
  /** The first preview has been drawn; the content is shown. */
  declare revealed: boolean;
  declare overlay: TemplateResult | null;
  /** The overlay takes no pointer: it is the overlay of a tool that the user left. */
  declare overlayInert: boolean;
  declare hintFilter: string;
  declare hintTransform: string;
  /** A rotation hint in radians. Zero is none. While set, the next preview keeps the zoom. */
  declare hintRotate: number;
  /**
   * The point a rotation hint turns about, in preview pixels, or null for the
   * centre of the preview. When the turned preview lands, the source pixel
   * under this point stays where it is on the stage.
   */
  declare hintPivot: { x: number; y: number } | null;
  /**
   * A CSS shape the preview is clipped to, or an empty string. A tool uses it
   * to take pixels away rather than paint over them: redact clips to the
   * crop so the stage's own backdrop shows around the picture, which is
   * the only way the checker carries through without seams. Unlike a hint it
   * survives the next preview, because the tool owns it.
   */
  declare clip: string;
  declare zoom: number;
  declare panEnabled: boolean;
  declare t: Translate;

  private canvas: HTMLCanvasElement | null = null;
  private drawnVersion = -1;
  private pan = { x: 0, y: 0 };
  private fitted = false;
  /** Preview px → source px of the drawn preview; a change means the stage shows another view. */
  private viewMap: Affine | null = null;
  private turnOf: { preview: PreviewState; turn: ViewTurn | null } | null = null;
  private lastTap: { x: number; y: number; at: number } | null = null;
  /**
   * True while the next transform should be animated. Every path that moves the
   * view sets it, so it can never linger from an earlier action into a drag.
   */
  private glide = false;
  /**
   * Set by a tool that wants the next preview to arrive as a movement rather
   * than a cut. Crop uses it: leaving the tool is the moment the image really
   * becomes the crop, and seeing it close is the only signal the user gets
   * that anything happened.
   */
  private glidePending = false;
  /** The fit that follows one frame after a crop result landed on its frame. */
  private fitNext = false;
  private resizeObserver: ResizeObserver | null = null;
  private readonly gestures = new GestureController(this, {
    drag: (e) => {
      if (!this.panEnabled) return;
      this.panBy(e.dx, e.dy);
    },
    // A second tap close to the first fits the image again (double-tap, double-click).
    tap: (e) => {
      const now = performance.now();
      const prev = this.lastTap;
      if (
        prev &&
        now - prev.at < DOUBLE_TAP_MS &&
        Math.hypot(e.x - prev.x, e.y - prev.y) < DOUBLE_TAP_PX
      ) {
        this.lastTap = null;
        this.fit(true);
        return;
      }
      this.lastTap = { x: e.x, y: e.y, at: now };
    },
    pinch: (e) => this.zoomAround(e.scale, e.cx, e.cy, e.dx, e.dy),
    wheelZoom: (e) => this.zoomAround(e.factor, e.cx, e.cy, 0, 0),
    // Plain scrolling pans only while the image is larger than the view;
    // otherwise the page scrolls as the user expects.
    wheelPan: (e) => {
      if (!this.overflows()) return false;
      this.panBy(e.dx, e.dy);
      return true;
    },
  });

  constructor() {
    super();
    this.preview = null;
    this.pending = false;
    this.revealed = false;
    this.overlay = null;
    this.overlayInert = false;
    this.hintFilter = '';
    this.hintTransform = '';
    this.hintRotate = 0;
    this.hintPivot = null;
    this.clip = '';
    this.zoom = 1;
    this.panEnabled = true;
    this.t = (key) => key;
  }

  get geometry(): Geometry | null {
    return this.preview?.geometry ?? null;
  }

  get imageWidth(): number {
    return this.preview?.image.width ?? 0;
  }

  get imageHeight(): number {
    return this.preview?.image.height ?? 0;
  }

  /**
   * The turn that gives the preview the orientation of the output, or null.
   * A tool that shows the image before the crop gets the turn and the flip of
   * the crop from it, so the picture does not turn when the tool changes.
   */
  get turn(): ViewTurn | null {
    const preview = this.preview;
    if (!preview) return null;
    if (this.turnOf?.preview !== preview) {
      const { image, geometry, viewGeometry } = preview;
      this.turnOf = {
        preview,
        turn: viewTurn(geometry, viewGeometry, image.width, image.height),
      };
    }
    return this.turnOf.turn;
  }

  /** The size of what the stage shows, in preview pixels: the box around the turned preview. */
  private get boxWidth(): number {
    return this.turn?.width ?? this.imageWidth;
  }

  private get boxHeight(): number {
    return this.turn?.height ?? this.imageHeight;
  }

  /** Converts a client point into preview image pixels. */
  toImage(clientX: number, clientY: number): { x: number; y: number } {
    const r = this.getBoundingClientRect();
    const x = (clientX - r.left - this.pan.x) / this.zoom;
    const y = (clientY - r.top - this.pan.y) / this.zoom;
    const turn = this.turn;
    return turn ? apply(invert(turn.toBox), x, y) : { x, y };
  }

  /** Asks for the next preview-driven view change to be animated, once. */
  glideNextView(): void {
    this.glidePending = true;
  }

  /** `glide` animates the move; a resize or a first load must not animate. */
  fit(glide = false): void {
    const w = this.boxWidth;
    const h = this.boxHeight;
    if (!w || !h) return;
    this.glide = glide;
    const r = this.getBoundingClientRect();
    this.zoom = this.fitZoom();
    this.pan = { x: (r.width - w * this.zoom) / 2, y: (r.height - h * this.zoom) / 2 };
    this.fitted = true;
    this.requestUpdate();
    this.viewChanged();
  }

  private fitZoom(): number {
    const r = this.getBoundingClientRect();
    const margin = 24;
    const zoom = Math.min(
      (r.width - margin) / this.boxWidth,
      (r.height - margin) / this.boxHeight,
      4,
    );
    return Math.max(zoom, 0.01);
  }

  /**
   * The CSS for a rotation hint: the turn about the pivot (see `origin`), at
   * the current zoom. When the turned preview lands, `draw` keeps that zoom
   * and the pivot (see `turned`), so the render lands on top of the hint.
   */
  private rotateHint(): string {
    const a = this.hintRotate;
    if (!a) return '';
    return `rotate(${(a * 180) / Math.PI}deg)`;
  }

  /**
   * The preview now shows another view of the same source (a tool switched
   * between cropped and uncropped, a resize changed the output). Keep the
   * source pixel under the view centre where it was and keep its size on
   * screen, instead of fitting and letting the image jump. A view that was
   * fitted is fitted again only when the steady view would overflow.
   */
  private reanchor(
    prev: Affine,
    next: Affine,
    keepZoom = false,
    pivot: { x: number; y: number } | null = null,
  ): void {
    const r = this.getBoundingClientRect();
    // The point on the stage that keeps its source pixel: the centre of the
    // view, or the pivot of the turn that lands.
    // The pivot is in the pixels of the preview that the hint turned. That
    // preview had no turn of its own: only the crop tool gives a pivot.
    const cx = pivot ? this.pan.x + pivot.x * this.zoom : r.width / 2;
    const cy = pivot ? this.pan.y + pivot.y * this.zoom : r.height / 2;
    const centre = apply(prev, (cx - this.pan.x) / this.zoom, (cy - this.pan.y) / this.zoom);
    const q = apply(invert(next), centre.x, centre.y);
    const zoom = Math.min(16, Math.max(0.05, (this.zoom * scaleOf(prev)) / scaleOf(next)));
    const iw = this.boxWidth * zoom;
    const ih = this.boxHeight * zoom;
    if (!keepZoom && this.fitted && (iw > r.width || ih > r.height)) {
      this.fit();
      return;
    }
    // No glide here on purpose: the point of re-anchoring is that the source
    // region does not appear to move at all. Animating it would show a slide
    // where the contract is that nothing happened.
    this.glide = false;
    this.zoom = zoom;
    const pan = { x: cx - q.x * zoom, y: cy - q.y * zoom };
    this.pan = pivot ? pan : this.clampPan(pan);
    // A turn about a point off the centre can leave space on one side of the
    // box. The render first lands where the hint showed it. Then the view
    // glides to where the image is in view, so the next zoom or pan does not
    // make it jump.
    if (pivot) void this.updateComplete.then(() => requestAnimationFrame(() => this.settle()));
    this.fitted = Math.abs(zoom - this.fitZoom()) < 1e-3;
    this.requestUpdate();
    this.viewChanged();
  }

  /** Glides the view to the nearest place that `clampPan` permits. */
  private settle(): void {
    const next = this.clampPan(this.pan);
    if (Math.abs(next.x - this.pan.x) < 0.5 && Math.abs(next.y - this.pan.y) < 0.5) return;
    this.glide = true;
    this.pan = next;
    this.requestUpdate();
    this.viewChanged();
  }

  /** True when the zoomed image is larger than the view in at least one axis. */
  private overflows(): boolean {
    const r = this.getBoundingClientRect();
    return this.boxWidth * this.zoom > r.width || this.boxHeight * this.zoom > r.height;
  }

  /**
   * Keeps the image in view: an image smaller than the view stays fully
   * visible, a larger one never shows empty space beyond its edges.
   */
  private clampPan(pan: { x: number; y: number }): { x: number; y: number } {
    const r = this.getBoundingClientRect();
    const iw = this.boxWidth * this.zoom;
    const ih = this.boxHeight * this.zoom;
    if (!iw || !ih) return pan;
    const axis = (v: number, size: number, view: number) =>
      size <= view ? clamp(v, 0, view - size) : clamp(v, view - size, 0);
    return { x: axis(pan.x, iw, r.width), y: axis(pan.y, ih, r.height) };
  }

  private panBy(dx: number, dy: number): void {
    const next = this.clampPan({ x: this.pan.x + dx, y: this.pan.y + dy });
    if (next.x === this.pan.x && next.y === this.pan.y) return;
    this.glide = false;
    this.glidePending = false;
    this.fitNext = false;
    this.pan = next;
    this.requestUpdate();
    this.viewChanged();
  }

  /** Zoom or pan changed: overlays scale their gizmos by zoom and must re-render. */
  private viewChanged(): void {
    this.dispatchEvent(
      new CustomEvent('stage-view', { detail: { zoom: this.zoom, pan: this.pan } }),
    );
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.resizeObserver = new ResizeObserver(() => {
      if (this.fitted) this.fit();
    });
    this.resizeObserver.observe(this);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.resizeObserver?.disconnect();
  }

  override firstUpdated(): void {
    this.canvas = this.renderRoot.querySelector('canvas');
    this.gestures.attach(this.renderRoot.querySelector('.viewport') as HTMLElement);
  }

  override updated(changed: Map<string, unknown>): void {
    if (changed.has('preview')) this.draw();
  }

  private draw(): void {
    const canvas = this.canvas;
    const preview = this.preview;
    if (!canvas || !preview) return;
    const { image } = preview;
    const sizeChanged = canvas.width !== image.width || canvas.height !== image.height;
    if (sizeChanged) {
      canvas.width = image.width;
      canvas.height = image.height;
    }
    // A rotation hint says the geometry change about to land is a turn: the
    // view then keeps its zoom, so the image and the crop frame stay where the
    // hint showed them, instead of fitting the larger box and shrinking both.
    const turned = this.hintRotate !== 0;
    const pivot = turned ? this.hintPivot : null;
    if (preview.version !== this.drawnVersion || sizeChanged) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const data = new Uint8ClampedArray(image.data.byteLength);
        data.set(image.data);
        ctx.putImageData(new ImageData(data, image.width, image.height), 0, 0);
      }
      this.drawnVersion = preview.version;
      this.revealed = true;
      // A real preview landed: drop tier-A hints.
      this.hintFilter = '';
      this.hintTransform = '';
      this.hintRotate = 0;
      this.hintPivot = null;
    }
    // What the stage shows, to source pixels: the turn first, then the preview.
    const turn = this.turn;
    const toSource = previewToSource(preview.viewGeometry);
    const nextMap = turn ? compose(toSource, invert(turn.toBox)) : toSource;
    const prevMap = this.viewMap;
    this.viewMap = nextMap;
    if (this.glidePending) {
      // A tool asked to be seen. Fit rather than re-anchor: a crop that just
      // took half the image away should end up filling the stage, which is
      // what makes the move read as the crop closing.
      this.glidePending = false;
      this.fitNext = false;
      if (prevMap && !sameAffine(prevMap, nextMap)) {
        // The move starts where the picture is. The new preview first lands
        // on top of the old one, and the fit starts one frame later.
        this.fitted = false;
        this.reanchor(prevMap, nextMap, true);
        this.fitNext = true;
        void this.updateComplete.then(() =>
          requestAnimationFrame(() => {
            // A pan or a zoom that came first has the view. The fit is then off.
            if (!this.fitNext) return;
            this.fitNext = false;
            this.fit(true);
          }),
        );
      } else this.fit(true);
    } else if (prevMap && !sameAffine(prevMap, nextMap))
      this.reanchor(prevMap, nextMap, turned, pivot);
    else if (!prevMap || (!this.fitted && sizeChanged)) this.fit();
  }

  private zoomAround(factor: number, cx: number, cy: number, dx: number, dy: number): void {
    const next = Math.min(16, Math.max(0.05, this.zoom * factor));
    const k = next / this.zoom;
    this.glide = false;
    this.glidePending = false;
    this.fitNext = false;
    this.zoom = next;
    this.pan = this.clampPan({
      x: cx - (cx - this.pan.x) * k + dx,
      y: cy - (cy - this.pan.y) * k + dy,
    });
    this.fitted = false;
    this.requestUpdate();
    this.viewChanged();
  }

  override render() {
    const w = this.imageWidth;
    const h = this.imageHeight;
    const transform = `translate(${this.pan.x}px, ${this.pan.y}px) scale(${this.zoom})`;
    const turn = this.turn;
    const turned = turn ? `matrix(${turn.toBox.join(',')})` : 'none';
    const hint = this.hintTransform || this.rotateHint();
    const pivot = this.hintRotate !== 0 ? this.hintPivot : null;
    const origin = pivot ? `${pivot.x}px ${pivot.y}px` : '50% 50%';
    return html`
      <div class="viewport ${this.revealed ? 'revealed' : ''}" part="viewport">
        <div class="content ${this.glide ? 'glide' : ''}" style="transform:${transform}">
         <div class="turned" style="transform:${turned}">
          <canvas
            part="canvas"
            class=${this.hintRotate !== 0 ? 'turning' : ''}
            width=${w}
            height=${h}
            style="filter:${this.hintFilter || 'none'};transform:${hint || 'none'};transform-origin:${origin};clip-path:${this.clip || 'none'}"
            role="img"
            aria-label="preview"
          ></canvas>
          ${
            this.overlay
              ? html`<div class="held" ?inert=${this.overlayInert}><svg class="overlay ${this.overlayInert ? 'inert' : ''}" part="overlay" width=${w} height=${h} viewBox="0 0 ${w} ${h}">${this.overlay}</svg></div>`
              : null
          }
         </div>
        </div>
      </div>
      ${this.pending ? html`<div class="pending" aria-hidden="true"></div>` : null}
      <button
        type="button"
        class="status"
        part="status"
        ?disabled=${this.fitted}
        title=${this.t('stage.fit')}
        aria-label=${`${this.t('stage.zoom', { percent: Math.round(this.zoom * 100) })}. ${this.t('stage.fit')}`}
        @click=${() => this.fit(true)}
      >${Math.round(this.zoom * 100)}%</button>
    `;
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
