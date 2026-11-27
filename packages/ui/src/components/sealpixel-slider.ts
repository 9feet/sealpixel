import { css, html, LitElement } from 'lit';
import { base } from '../theme.js';

/**
 * A value dial. The scale travels under a fixed needle the way a thumbwheel
 * does, instead of a thumb travelling along a rail, because the bar at the
 * bottom of the editor gives a control one row: the number stays in the same
 * place and the moving texture is what shows the change.
 *
 * Underneath it is still `input[type=range]`, so the control keeps native
 * keyboard handling, the `slider` role and the value semantics a screen reader
 * and an audit expect. The input does not take the pointer; the wrapper does,
 * and it moves the value by how far the pointer travelled rather than by where
 * it landed. Dragging a wheel is relative, and a range input is not.
 *
 * Emits `slide` while dragging (tier-A hints) and `commit` on release
 * (dispatch an op). Keyboard: an arrow moves a hundredth of the range, Shift
 * a tenth, each rounded to the step. A key emits `slide` at once and `commit`
 * once the keys have rested for `KEY_REST_MS`, so a held key moves the
 * preview and writes one op, like a drag does. Losing focus commits at once.
 * A click on the dial puts the keyboard on it and writes nothing.
 */
/** How long the keys have to rest before a keyboard change commits. */
const KEY_REST_MS = 250;

/**
 * The default action of `mousedown` moves focus to the nearest focusable
 * ancestor of its target, which is the editor, and so undoes the focus the
 * pointer handler just gave the input. Prevented, the keyboard stays on the
 * dial the user touched. The compatibility `mousedown` after a touch is
 * covered too.
 */
const keepFocus = (e: MouseEvent) => e.preventDefault();

export class SealpixelSlider extends LitElement {
  static override styles = [
    base,
    css`
      :host {
        display: block;
        --tick: var(--sealpixel-color-fg-muted);
      }
      .row {
        display: flex;
        justify-content: center;
        align-items: baseline;
        gap: calc(var(--sealpixel-space) * 0.75);
        margin-bottom: 2px;
      }
      label {
        color: var(--sealpixel-color-fg-muted);
        font-size: calc(var(--sealpixel-font-size) * 11 / 14);
        letter-spacing: 0.012em;
      }
      /* The value is the thing being read, so it keeps its size. */
      output {
        font-size: calc(var(--sealpixel-font-size) * 13 / 14);
        font-variant-numeric: tabular-nums;
        color: var(--sealpixel-color-fg);
        font-weight: 600;
        transition: color var(--sealpixel-transition);
      }
      .dial {
        position: relative;
        height: var(--sealpixel-control-height);
        overflow: hidden;
        cursor: ew-resize;
        touch-action: none;
        /* The ends fade out, so the scale reads as a wheel and not as a rail. */
        mask-image: linear-gradient(to right, transparent, #000 12%, #000 88%, transparent);
      }
      :host([disabled]) .dial {
        cursor: default;
        opacity: 0.45;
      }
      /*
       * Twice the width of the dial, centred, with the range drawn across its
       * middle half. That leaves half a dial of blank scale at each end, which
       * is exactly the travel needed to bring either end of the range under
       * the needle in the centre.
       */
      .scale {
        position: absolute;
        inset: 0;
        left: -50%;
        width: 200%;
        background-image:
          linear-gradient(to right, var(--sealpixel-color-fg-muted) 0 2px, transparent 2px),
          repeating-linear-gradient(to right, var(--tick) 0 2px, transparent 2px 14px);
        background-size:
          50% 40%,
          50% 22%;
        background-position: center center;
        background-repeat: no-repeat;
        opacity: 0.45;
        transition: opacity var(--sealpixel-duration) var(--sealpixel-ease);
      }
      .dial:hover .scale {
        opacity: 0.7;
      }
      .needle {
        position: absolute;
        left: 50%;
        top: 18%;
        bottom: 18%;
        width: 2px;
        margin-left: -1px;
        border-radius: 2px;
        background: var(--sealpixel-color-accent);
        transition: transform var(--sealpixel-duration) var(--sealpixel-ease-spring);
      }
      .dial:active .needle {
        transform: scaleY(1.25);
      }
      /*
       * The input carries the keyboard and the semantics, never the pointer: a
       * range maps a click to where it landed, and a wheel has to move by how
       * far the pointer travelled instead.
       */
      input {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        margin: 0;
        opacity: 0;
        pointer-events: none;
        appearance: none;
        background: transparent;
      }
      .dial:has(input:focus-visible) {
        outline: 2px solid var(--sealpixel-color-focus);
        outline-offset: 2px;
        border-radius: var(--sealpixel-radius-sm);
      }
    `,
  ];

  static override properties = {
    label: { type: String },
    value: { type: Number },
    min: { type: Number },
    max: { type: Number },
    step: { type: Number },
    format: { attribute: false },
    disabled: { type: Boolean, reflect: true },
    detent: { type: Number },
  };

  declare label: string;
  declare value: number;
  declare min: number;
  declare max: number;
  declare step: number;
  declare format: (v: number) => string;
  declare disabled: boolean;
  /** Value the dial snaps to when it passes close by, usually the neutral one. */
  declare detent: number | null;

  constructor() {
    super();
    this.label = '';
    this.value = 0;
    this.min = -1;
    this.max = 1;
    this.step = 0.01;
    this.format = (v) => v.toFixed(2);
    this.disabled = false;
    this.detent = null;
  }

  override render() {
    const id = 'slider';
    const span = this.max - this.min || 1;
    const t = (this.value - this.min) / span;
    // The scale is twice as wide as the dial, so half of it is one dial width.
    const travel = (0.5 - t) * 50;
    return html`
      <div class="row">
        <label for=${id}>${this.label}</label>
        <output for=${id} aria-hidden="true">${this.format(this.value)}</output>
      </div>
      <div
        class="dial"
        part="dial"
        @mousedown=${keepFocus}
        @pointerdown=${this.onPointerDown}
        @pointermove=${this.onPointerMove}
        @pointerup=${this.onPointerEnd}
        @pointercancel=${this.onPointerEnd}
        @lostpointercapture=${this.onPointerEnd}
      >
        <div class="scale" style="transform:translateX(${travel}%)"></div>
        <div class="needle"></div>
        <input
          part="input"
          id=${id}
          type="range"
          .value=${String(this.value)}
          min=${this.min}
          max=${this.max}
          step=${this.step}
          ?disabled=${this.disabled}
          aria-valuetext=${this.format(this.value)}
          @input=${this.onInput}
          @change=${this.onChange}
          @keydown=${this.onKeydown}
          @blur=${this.commitKeys}
        />
      </div>
    `;
  }

  private dragging = false;

  /** Whether the current drag has moved the value; a bare click commits nothing. */
  private dragMoved = false;

  private suppressChange = false;

  /** Client x where the current drag last moved the value. */
  private lastX = 0;

  /** The commit a keyboard change is waiting to make. */
  private keyCommit: ReturnType<typeof setTimeout> | null = null;

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.commitKeys();
  }

  private get input(): HTMLInputElement | null {
    return this.renderRoot.querySelector('input');
  }

  private clamp(v: number): number {
    return Math.min(this.max, Math.max(this.min, v));
  }

  /** Rounds to the step and keeps the value in range. */
  private snap(v: number): number {
    const stepped = this.step > 0 ? Math.round(v / this.step) * this.step : v;
    return this.clamp(Number(stepped.toFixed(6)));
  }

  /**
   * Rounds to the step, then pulls to the detent when the value passes close
   * to it. Without that, landing exactly on neutral takes luck. For the
   * pointer only: a key moves by less than the detent reaches, and would
   * never get past it.
   */
  private quantize(v: number): number {
    const exact = this.snap(v);
    if (this.detent === null) return exact;
    const span = this.max - this.min || 1;
    return Math.abs(exact - this.detent) < span * 0.015 ? this.detent : exact;
  }

  private onPointerDown = (e: PointerEvent) => {
    if (this.disabled || (e.button !== 0 && e.pointerType === 'mouse')) return;
    // A keyboard change still waiting to commit goes first, so the log gets
    // the two changes in the order they were made.
    this.commitKeys();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    this.dragging = true;
    this.dragMoved = false;
    this.suppressChange = false;
    this.lastX = e.clientX;
    // The pointer never reaches the input, so focus it by hand: a drag should
    // leave the keyboard on the control the user just touched.
    this.input?.focus();
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.dragging) return;
    const width = (e.currentTarget as HTMLElement).clientWidth || 1;
    // One dial width of travel covers the whole range, so a drag is as precise
    // as the rail it replaces.
    const moved = ((e.clientX - this.lastX) / width) * (this.max - this.min);
    const next = this.quantize(this.value + moved);
    if (next === this.value) return;
    this.lastX = e.clientX;
    this.value = next;
    this.dragMoved = true;
    this.dispatchEvent(new CustomEvent('slide', { detail: next, bubbles: true, composed: true }));
  };

  private onPointerEnd = (e: PointerEvent) => {
    if (!this.dragging) return;
    this.dragging = false;
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    // A click that moved nothing has nothing to write; it only put the
    // keyboard on the dial.
    if (!this.dragMoved) return;
    this.dispatchEvent(
      new CustomEvent('commit', { detail: this.value, bubbles: true, composed: true }),
    );
    // A `change` from the input can still arrive in a later task; it must not
    // commit the same value twice. Cleared by the next interaction.
    this.suppressChange = true;
    setTimeout(() => {
      this.suppressChange = false;
    }, 500);
  };

  private onInput = (e: Event) => {
    if (!this.dragging) this.suppressChange = false;
    this.value = Number((e.target as HTMLInputElement).value);
    this.dispatchEvent(
      new CustomEvent('slide', { detail: this.value, bubbles: true, composed: true }),
    );
  };

  private onChange = (e: Event) => {
    if (this.dragging || this.suppressChange) return;
    this.value = Number((e.target as HTMLInputElement).value);
    this.dispatchEvent(
      new CustomEvent('commit', { detail: this.value, bubbles: true, composed: true }),
    );
  };

  private onKeydown = (e: KeyboardEvent) => {
    this.suppressChange = false;
    const dir =
      e.key === 'ArrowRight' || e.key === 'ArrowUp'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowDown'
          ? -1
          : 0;
    if (dir === 0 || this.disabled) return;
    // The native step is the resolution of the value, not a distance worth a
    // key press: on a dial it is one tick, and a press should be seen.
    e.preventDefault();
    const span = this.max - this.min || 1;
    const next = this.snap(this.value + dir * span * (e.shiftKey ? 0.1 : 0.01));
    if (next === this.value) return;
    this.value = next;
    this.dispatchEvent(new CustomEvent('slide', { detail: next, bubbles: true, composed: true }));
    if (this.keyCommit !== null) clearTimeout(this.keyCommit);
    this.keyCommit = setTimeout(this.commitKeys, KEY_REST_MS);
  };

  /** Commits a pending keyboard change now. Nothing pending, nothing done. */
  private commitKeys = () => {
    if (this.keyCommit === null) return;
    clearTimeout(this.keyCommit);
    this.keyCommit = null;
    this.dispatchEvent(
      new CustomEvent('commit', { detail: this.value, bubbles: true, composed: true }),
    );
  };
}
