import { css, html, LitElement } from 'lit';
import { base } from '../theme.js';

export class SealpixelButton extends LitElement {
  static override styles = [
    base,
    css`
      :host {
        display: inline-block;
      }
      /*
       * The fill carries the button, not an outline. On a surface two steps
       * lighter than the bar a control reads on its own, and a row of six
       * outlined boxes was competing with the photo above it. The border stays
       * declared, transparent, so a theme can put it back and nothing shifts.
       */
      button {
        min-width: var(--sealpixel-control-height);
        min-height: var(--sealpixel-control-height);
        padding: 0 calc(var(--sealpixel-space) * 1.5);
        border: 1px solid transparent;
        border-radius: var(--sealpixel-radius-pill);
        background: var(--sealpixel-color-surface-2);
        color: var(--sealpixel-color-fg);
        font: inherit;
        font-size: calc(var(--sealpixel-font-size) * 13 / 14);
        font-weight: 500;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: var(--sealpixel-space);
        width: 100%;
        transition:
          background var(--sealpixel-transition),
          border-color var(--sealpixel-transition),
          color var(--sealpixel-transition),
          box-shadow var(--sealpixel-duration) var(--sealpixel-ease-out),
          opacity var(--sealpixel-transition),
          transform var(--sealpixel-duration) var(--sealpixel-ease-spring);
      }
      button:hover:not(:disabled) {
        background: var(--sealpixel-color-surface-3, var(--sealpixel-color-surface-2));
      }
      /*
       * The press scales down rather than nudging the button down by a pixel.
       * A translate moves the label against a static border and reads as a
       * glitch on a 44 px target; the scale keeps every edge moving together.
       * It also settles fast enough to finish inside a normal tap.
       */
      button:active:not(:disabled) {
        transform: scale(0.96);
        transition-duration: var(--sealpixel-duration-fast);
        transition-timing-function: var(--sealpixel-ease);
      }
      button:disabled {
        opacity: 0.45;
        cursor: default;
      }
      :host([variant='primary']) button {
        background: var(--sealpixel-color-accent);
        border-color: var(--sealpixel-color-accent);
        color: var(--sealpixel-color-accent-fg);
      }
      :host([variant='ghost']) button {
        background: transparent;
        border-color: transparent;
      }
      :host([pressed]) button {
        background: var(--sealpixel-color-accent-soft, transparent);
        border-color: var(--sealpixel-color-accent);
        color: var(--sealpixel-color-fg);
      }
      /*
       * A brightness filter used to do this. It repaints the whole button
       * including its text and washes out a light accent, so the hover now
       * lifts the button instead of bleaching it.
       */
      :host([variant='primary']) button {
        box-shadow: var(--sealpixel-shadow-sm, none);
      }
      :host([variant='primary']) button:hover:not(:disabled) {
        box-shadow: var(--sealpixel-shadow-raised, none);
        transform: translateY(-1px);
      }
      :host([variant='primary']) button:active:not(:disabled) {
        box-shadow: var(--sealpixel-shadow-sm, none);
        transform: scale(0.96);
      }
    `,
  ];

  static override properties = {
    disabled: { type: Boolean, reflect: true },
    pressed: { type: Boolean, reflect: true },
    variant: { type: String, reflect: true },
    label: { type: String },
  };

  declare disabled: boolean;
  declare pressed: boolean;
  declare variant: 'default' | 'primary' | 'ghost';
  declare label: string;

  constructor() {
    super();
    this.disabled = false;
    this.pressed = false;
    this.variant = 'default';
    this.label = '';
  }

  override render() {
    return html`<button
      part="button"
      type="button"
      ?disabled=${this.disabled}
      aria-pressed=${this.pressed ? 'true' : 'false'}
      aria-label=${this.label || undefined}
      title=${this.label || undefined}
    >
      <slot></slot>
    </button>`;
  }
}
