import { css, html, LitElement } from 'lit';
import { base } from '../theme.js';

/** Delay before a held button starts repeating, then the interval between steps. */
const REPEAT_DELAY_MS = 400;
const REPEAT_MS = 60;

/**
 * A number with a floor. Where the dial is for a value the user feels their way
 * to from a middle, this is for one they already know: a font size, a line
 * width, a corner radius. It reads, it types, and it nudges by one, which is
 * everything a magnitude needs and none of what a wheel is good at. It also
 * costs about a fifth of the width.
 *
 * The value is a real `input[type=number]`, so the keyboard, the spinbutton
 * role and the value semantics are the platform's. Holding a button repeats;
 * holding Shift steps by ten.
 *
 * Emits `slide` while a held button is repeating (tier-A hints) and `commit`
 * when the value settles, so a held button writes one operation and not forty.
 */
export class SealpixelStepper extends LitElement {
  static override styles = [
    base,
    css`
      :host {
        display: block;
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
      .box {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        height: var(--sealpixel-control-height);
        padding: 2px;
        background: var(--sealpixel-color-surface-2);
        border: 1px solid transparent;
        border-radius: var(--sealpixel-radius-pill);
      }
      :host([disabled]) .box {
        opacity: 0.45;
      }
      button {
        width: calc(var(--sealpixel-control-height) - 6px);
        height: calc(var(--sealpixel-control-height) - 6px);
        display: grid;
        place-items: center;
        border: 0;
        border-radius: 50%;
        background: transparent;
        color: var(--sealpixel-color-fg-muted);
        font: inherit;
        font-size: calc(var(--sealpixel-font-size) * 15 / 14);
        line-height: 1;
        cursor: pointer;
        transition:
          background var(--sealpixel-transition),
          color var(--sealpixel-transition),
          transform var(--sealpixel-duration) var(--sealpixel-ease-spring);
      }
      button:hover:not(:disabled) {
        background: var(--sealpixel-color-surface);
        color: var(--sealpixel-color-fg);
      }
      button:active:not(:disabled) {
        transform: scale(0.9);
        transition-duration: var(--sealpixel-duration-fast);
      }
      button:disabled {
        opacity: 0.4;
        cursor: default;
      }
      /*
       * The field sizes to its digits rather than to the platform's idea of a
       * number box, and the native spinners go: the two buttons are the spinner.
       */
      input {
        width: 3.4em;
        min-width: 0;
        height: 100%;
        padding: 0;
        border: 0;
        background: transparent;
        color: var(--sealpixel-color-fg);
        font: inherit;
        font-size: calc(var(--sealpixel-font-size) * 13 / 14);
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        text-align: center;
        appearance: textfield;
      }
      input::-webkit-outer-spin-button,
      input::-webkit-inner-spin-button {
        appearance: none;
        margin: 0;
      }
      input:focus {
        outline: none;
      }
      .box:has(input:focus-visible) {
        outline: 2px solid var(--sealpixel-color-focus);
        outline-offset: 2px;
      }
      .unit {
        padding-right: 6px;
        color: var(--sealpixel-color-fg-muted);
        font-size: calc(var(--sealpixel-font-size) * 11 / 14);
      }
    `,
  ];

  static override properties = {
    label: { type: String },
    value: { type: Number },
    min: { type: Number },
    max: { type: Number },
    step: { type: Number },
    unit: { type: String },
    decimals: { type: Number },
    disabled: { type: Boolean, reflect: true },
  };

  declare label: string;
  declare value: number;
  declare min: number;
  declare max: number;
  declare step: number;
  /** Shown after the number, unstyled: `px`, `%`. Empty for a bare ratio. */
  declare unit: string;
  /** Digits after the point, for both the field and the rounding. */
  declare decimals: number;
  declare disabled: boolean;

  constructor() {
    super();
    this.label = '';
    this.value = 0;
    this.min = 0;
    this.max = 100;
    this.step = 1;
    this.unit = '';
    this.decimals = 0;
    this.disabled = false;
  }

  override render() {
    const id = 'stepper';
    return html`
      <div class="row">
        <label for=${id}>${this.label}</label>
      </div>
      <div class="box" part="stepper">
        <button
          type="button"
          part="step-down"
          aria-label=${`${this.label} −`}
          ?disabled=${this.disabled || this.value <= this.min}
          @pointerdown=${(e: PointerEvent) => this.hold(e, -1)}
          @pointerup=${this.release}
          @pointercancel=${this.release}
          @pointerleave=${this.release}
        >−</button>
        <input
          part="input"
          id=${id}
          type="number"
          inputmode="decimal"
          .value=${this.value.toFixed(this.decimals)}
          min=${this.min}
          max=${this.max}
          step=${this.step}
          ?disabled=${this.disabled}
          aria-label=${this.label}
          @change=${this.onChange}
          @keydown=${this.onKeydown}
        />
        ${this.unit ? html`<span class="unit" aria-hidden="true">${this.unit}</span>` : ''}
        <button
          type="button"
          part="step-up"
          aria-label=${`${this.label} +`}
          ?disabled=${this.disabled || this.value >= this.max}
          @pointerdown=${(e: PointerEvent) => this.hold(e, 1)}
          @pointerup=${this.release}
          @pointercancel=${this.release}
          @pointerleave=${this.release}
        >+</button>
      </div>
    `;
  }

  private timer: ReturnType<typeof setTimeout> | null = null;

  private repeating = false;

  private clamp(v: number): number {
    const factor = 10 ** this.decimals;
    const rounded = Math.round(v * factor) / factor;
    return Math.min(this.max, Math.max(this.min, rounded));
  }

  private emit(name: 'slide' | 'commit'): void {
    this.dispatchEvent(
      new CustomEvent(name, { detail: this.value, bubbles: true, composed: true }),
    );
  }

  /** One step. `live` reports progress; the commit follows when the button goes up. */
  private bump(dir: 1 | -1, shift: boolean, live: boolean): void {
    const next = this.clamp(this.value + dir * this.step * (shift ? 10 : 1));
    if (next === this.value) return;
    this.value = next;
    this.emit(live ? 'slide' : 'commit');
  }

  private hold = (e: PointerEvent, dir: 1 | -1) => {
    if (this.disabled || (e.button !== 0 && e.pointerType === 'mouse')) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    this.repeating = false;
    this.bump(dir, e.shiftKey, false);
    this.timer = setTimeout(() => {
      this.repeating = true;
      this.timer = setInterval(() => this.bump(dir, e.shiftKey, true), REPEAT_MS);
    }, REPEAT_DELAY_MS);
  };

  private release = () => {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      clearInterval(this.timer);
      this.timer = null;
    }
    // A single tap already committed; only a repeat still owes one.
    if (this.repeating) {
      this.repeating = false;
      this.emit('commit');
    }
  };

  private onChange = (e: Event) => {
    const raw = Number((e.target as HTMLInputElement).value);
    this.value = this.clamp(Number.isFinite(raw) ? raw : this.value);
    // Put the clamped value back, so 9999 in a 0..512 field does not stay there.
    (e.target as HTMLInputElement).value = this.value.toFixed(this.decimals);
    this.emit('commit');
  };

  private onKeydown = (e: KeyboardEvent) => {
    // The field's own arrow handling ignores `decimals` and never fires until
    // blur, so the stepper takes them and commits straight away.
    const dir = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
    if (dir === 0) return;
    e.preventDefault();
    this.bump(dir, e.shiftKey, false);
  };

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.release();
  }
}
