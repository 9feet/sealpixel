import type { SessionState } from '@sealpixel/core';
import { css, html, LitElement, nothing } from 'lit';
import { icons } from '../icons.js';
import { base } from '../theme.js';

/** Undo, redo, history scrubber, export and download. */
export class SealpixelNav extends LitElement {
  static override styles = [
    base,
    css`
      :host {
        display: flex;
        align-items: center;
        gap: var(--sealpixel-space);
        padding: 4px var(--sealpixel-space);
        background: var(--sealpixel-color-surface);
        border-bottom: 1px solid var(--sealpixel-color-border);
        min-height: var(--sealpixel-toolbar-size);
        min-width: 0;
        container-type: inline-size;
        overflow: hidden;
      }
      sealpixel-button {
        flex: 0 0 auto;
      }
      .history {
        flex: 1;
        display: flex;
        align-items: center;
        gap: var(--sealpixel-space);
        min-width: 0;
      }
      input[type='range'] {
        flex: 1;
        min-width: 60px;
        accent-color: var(--sealpixel-color-accent);
        height: var(--sealpixel-touch-target);
        margin: 0;
        appearance: none;
        background: transparent;
      }
      input[type='range']::-webkit-slider-runnable-track {
        height: 3px;
        border-radius: 999px;
        background: var(--sealpixel-color-surface-3, var(--sealpixel-color-border));
      }
      input[type='range']::-moz-range-track {
        height: 3px;
        border-radius: 999px;
        background: var(--sealpixel-color-surface-3, var(--sealpixel-color-border));
      }
      input[type='range']::-webkit-slider-thumb {
        appearance: none;
        width: 16px;
        height: 16px;
        margin-top: -6.5px;
        border-radius: 50%;
        background: var(--sealpixel-color-accent);
        border: 3px solid var(--sealpixel-color-surface);
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
      }
      input[type='range']::-moz-range-thumb {
        width: 10px;
        height: 10px;
        border-radius: 50%;
        background: var(--sealpixel-color-accent);
        border: 3px solid var(--sealpixel-color-surface);
      }
      .status {
        color: var(--sealpixel-color-fg-muted);
        font-size: calc(var(--sealpixel-font-size) * 12 / 14);
        white-space: nowrap;
        font-variant-numeric: tabular-nums;
      }
      [part='dimensions'] {
        padding: 4px 10px;
        border-radius: 999px;
        background: var(--sealpixel-color-surface-2);
      }
      .spacer {
        flex: 1;
      }
      @container (max-width: 36rem) {
        .status {
          display: none;
        }
        sealpixel-button[part='export'] {
          display: none;
        }
      }
    `,
  ];

  static override properties = {
    state: { attribute: false },
    t: { attribute: false },
    busy: { type: Boolean },
    canExport: { type: Boolean },
    showExport: { type: Boolean },
    showDownload: { type: Boolean },
    showHistory: { type: String },
    downloadLabel: { type: String },
  };

  declare state: SessionState | null;
  declare t: (key: string, params?: Record<string, string | number>) => string;
  declare busy: boolean;
  declare canExport: boolean;
  /** False hides Export: nobody listens for the result. */
  declare showExport: boolean;
  /** False hides Download; hosts that only consume `sealpixel:process` set it. */
  declare showDownload: boolean;
  /** `all`: undo, redo and the timeline; `buttons`: undo and redo only; `none`: nothing. */
  declare showHistory: 'all' | 'buttons' | 'none';
  /** Overrides the localized Download label. */
  declare downloadLabel: string | null;

  constructor() {
    super();
    this.state = null;
    this.t = (k) => k;
    this.busy = false;
    this.canExport = true;
    this.showExport = true;
    this.showDownload = true;
    this.showHistory = 'all';
    this.downloadLabel = null;
  }

  override render() {
    const s = this.state;
    const ready = s?.status === 'ready';
    const total = s?.history.log.ops.length ?? 0;
    const index = s?.history.index ?? 0;
    const out = s?.preview?.geometry.logicalOut;
    return html`
      ${
        this.showHistory === 'none'
          ? nothing
          : html`<sealpixel-button variant="ghost" part="undo" exportparts="button" .label=${this.t('nav.undo')} ?disabled=${!ready || index === 0} @click=${() => this.emit('undo')}>${icons.undo}</sealpixel-button>
              <sealpixel-button variant="ghost" part="redo" exportparts="button" .label=${this.t('nav.redo')} ?disabled=${!ready || index >= total} @click=${() => this.emit('redo')}>${icons.redo}</sealpixel-button>`
      }
      ${
        this.showHistory === 'all'
          ? html`<div class="history">
              <input
                part="history"
                type="range"
                min="0"
                max=${total}
                step="1"
                .value=${String(index)}
                ?disabled=${!ready || total === 0}
                aria-label=${this.t('nav.history')}
                aria-valuetext=${`${index} / ${total}`}
                @input=${(e: Event) => this.emit('time-travel', Number((e.target as HTMLInputElement).value))}
              />
              <span class="status" aria-hidden="true">${index}/${total}</span>
            </div>`
          : html`<div class="spacer"></div>`
      }
      <span class="status" role="status" aria-live="polite" part="dimensions">
        ${out ? this.t('status.dimensions', { width: out.width, height: out.height }) : ''}
      </span>
      ${
        this.showExport
          ? html`<sealpixel-button part="export" exportparts="button" .label=${this.t('nav.export')} ?disabled=${!ready || this.busy || !this.canExport} @click=${() => this.emit('export')}>
              ${this.t('nav.export')}
            </sealpixel-button>`
          : nothing
      }
      ${
        this.showDownload
          ? html`<sealpixel-button variant="primary" part="download" exportparts="button" .label=${this.downloadLabel ?? this.t('nav.download')} ?disabled=${!ready || this.busy || !this.canExport} @click=${() => this.emit('download')}>
              ${icons.download} ${this.downloadLabel ?? this.t('nav.download')}
            </sealpixel-button>`
          : nothing
      }
    `;
  }

  private emit(name: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(`nav-${name}`, { detail, bubbles: true, composed: true }));
  }
}
