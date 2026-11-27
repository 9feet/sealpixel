import { css, html, LitElement, nothing } from 'lit';
import { base } from '../theme.js';
import type { UiTool } from '../tool.js';

/** Tool switcher with roving tabindex. Horizontal on narrow layouts, vertical on wide. */
export class SealpixelToolbar extends LitElement {
  static override styles = [
    base,
    css`
      :host {
        display: flex;
        padding: 4px;
        background: var(--sealpixel-color-surface);
        border-top: 1px solid var(--sealpixel-color-border);
        overflow: auto;
        scrollbar-width: thin;
        /* Arrow keys move the roving tabindex; the scroll follows it smoothly. */
        scroll-behavior: smooth;
      }
      .tools {
        display: flex;
        gap: 4px;
        /* Centres when it fits, scrolls from the first button when it does not. */
        margin: auto;
      }
      :host([orientation='vertical']) {
        border-top: none;
        border-right: 1px solid var(--sealpixel-color-border);
        /* The rail has a fixed width: a long label truncates, it never scrolls sideways. */
        overflow-x: hidden;
      }
      :host([orientation='vertical']) .tools {
        flex-direction: column;
        margin: 0;
        width: 100%;
        min-width: 0;
      }
      :host([orientation='vertical']) button {
        width: 100%;
        min-width: 0;
      }
      /* A long label (German, for example) must not widen the horizontal bar. */
      :host(:not([orientation='vertical'])) button {
        max-inline-size: var(--sealpixel-toolbar-label-max, 88px);
      }
      button {
        min-width: var(--sealpixel-touch-target);
        min-height: calc(var(--sealpixel-touch-target) + 10px);
        border: 1px solid transparent;
        border-radius: var(--sealpixel-radius);
        background: transparent;
        color: var(--sealpixel-color-fg-muted);
        font: inherit;
        font-size: calc(var(--sealpixel-font-size) * 11 / 14);
        font-weight: 500;
        letter-spacing: 0.01em;
        cursor: pointer;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 4px;
        padding: 6px 4px;
        max-width: 100%;
        transition:
          background var(--sealpixel-transition),
          color var(--sealpixel-transition);
      }
      button:hover {
        color: var(--sealpixel-color-fg);
        background: var(--sealpixel-color-surface-2);
      }
      button[aria-pressed='true'] {
        color: var(--sealpixel-color-accent);
        background: var(--sealpixel-color-accent-soft, var(--sealpixel-color-surface-2));
      }
      .icon {
        font-size: calc(var(--sealpixel-font-size) * 20 / 14);
        line-height: 1;
        width: 28px;
        height: 28px;
        display: grid;
        place-items: center;
        /* The chip sits inside the button, so it takes the small radius the
           theme pairs with --sealpixel-radius. A pill rule on ::part(tool)
           can set the token too and round the chip with the button. */
        border-radius: var(--sealpixel-radius-sm);
        /*
         * The filled pill is the one element that says which tool is open, so
         * it is the one that earns a spring. Colour and shadow ride the
         * standard curve underneath, otherwise the overshoot shows up as a
         * flash of accent at the edges.
         */
        transition:
          transform var(--sealpixel-duration) var(--sealpixel-ease-spring),
          background var(--sealpixel-duration) var(--sealpixel-ease),
          color var(--sealpixel-duration) var(--sealpixel-ease),
          box-shadow var(--sealpixel-duration) var(--sealpixel-ease);
      }
      button:hover .icon {
        transform: translateY(-1px);
      }
      button[aria-pressed='true'] .icon {
        background: var(--sealpixel-color-accent);
        color: var(--sealpixel-color-accent-fg);
        box-shadow: var(--sealpixel-shadow-sm, none);
        transform: none;
      }
      button:active .icon {
        transform: scale(0.92);
        transition-duration: var(--sealpixel-duration-fast);
      }
      .label {
        /*
         * A block as wide as the button, so the ellipsis applies in every
         * engine. It must not shrink: a flex item with overflow hidden may
         * collapse in the column and cut the descenders. The line height stays
         * inherited, because the host page sets it and the panel measures it.
         */
        display: block;
        box-sizing: border-box;
        width: 100%;
        flex: none;
        min-width: 0;
        max-width: 100%;
        text-align: center;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      /* A count over the icon's corner, notification style. Hidden at zero. */
      .icon-wrap {
        position: relative;
      }
      .badge {
        position: absolute;
        top: -6px;
        right: -10px;
        min-width: 16px;
        height: 16px;
        padding: 0 4px;
        box-sizing: border-box;
        border-radius: 999px;
        background: var(--sealpixel-color-accent);
        color: var(--sealpixel-color-accent-fg);
        font-size: calc(var(--sealpixel-font-size) * 10 / 14);
        line-height: 16px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        text-align: center;
        pointer-events: none;
      }
      .sr-only {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip: rect(0 0 0 0);
        white-space: nowrap;
      }
    `,
  ];

  static override properties = {
    tools: { attribute: false },
    badges: { attribute: false },
    active: { type: String },
    orientation: { type: String, reflect: true },
    t: { attribute: false },
  };

  declare tools: UiTool[];
  /** Counts by tool id, shown as a bubble on the button; a missing or zero entry shows nothing. */
  declare badges: Record<string, number>;
  declare active: string | null;
  declare orientation: 'horizontal' | 'vertical';
  declare t: (key: string, params?: Record<string, string | number>) => string;

  constructor() {
    super();
    this.tools = [];
    this.badges = {};
    this.active = null;
    this.orientation = 'horizontal';
    this.t = (k) => k;
  }

  override render() {
    return html`<div class="tools" role="toolbar" aria-orientation=${this.orientation} @keydown=${this.onKeydown}>
      ${this.tools.map(
        (tool, i) => html`<button
          part="tool"
          type="button"
          data-tool=${tool.id}
          title=${this.t(tool.label)}
          aria-pressed=${this.active === tool.id ? 'true' : 'false'}
          tabindex=${this.active === tool.id || (this.active === null && i === 0) ? 0 : -1}
          @click=${() => this.select(tool.id)}
        >
          <span class="icon-wrap">
            <span class="icon" aria-hidden="true">${tool.icon}</span>
            ${
              this.badges[tool.id]
                ? html`<span part="badge" class="badge" aria-hidden="true">${(this.badges[tool.id] as number) > 99 ? '99+' : this.badges[tool.id]}</span>
                  <span class="sr-only">${this.t('tool.badge', { count: this.badges[tool.id] as number })}</span>`
                : nothing
            }
          </span>
          <span class="label">${this.t(tool.label)}</span>
        </button>`,
      )}
    </div>`;
  }

  private select(id: string): void {
    this.dispatchEvent(
      new CustomEvent('tool-select', { detail: id, bubbles: true, composed: true }),
    );
  }

  private onKeydown = (e: KeyboardEvent) => {
    const keys =
      this.orientation === 'vertical' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
    const dir = e.key === keys[0] ? -1 : e.key === keys[1] ? 1 : 0;
    if (dir === 0) return;
    e.preventDefault();
    const idx = Math.max(
      0,
      this.tools.findIndex((t) => t.id === this.active),
    );
    const next = this.tools[(idx + dir + this.tools.length) % this.tools.length];
    if (next) {
      this.select(next.id);
      this.updateComplete.then(() =>
        (this.renderRoot.querySelector(`[data-tool="${next.id}"]`) as HTMLElement | null)?.focus(),
      );
    }
  };
}
