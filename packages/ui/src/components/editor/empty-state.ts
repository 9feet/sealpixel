import type { SessionState } from '@sealpixel/core';
import { html, type TemplateResult } from 'lit';
import type { I18n } from '../../i18n.js';

export interface EmptyStateOptions {
  state: SessionState | null;
  t: I18n['t'];
  /** Whether a file is dragged over the drop area. */
  dragover: boolean;
  setDragover: (dragover: boolean) => void;
  /** Called with the chosen or dropped files. */
  onFiles: (files: FileList | null) => void;
}

/** What the stage area shows without an image: the loading mark, or the drop area and file picker. */
export function renderEmpty({
  state,
  t,
  dragover,
  setDragover,
  onFiles,
}: EmptyStateOptions): TemplateResult {
  if (state?.status === 'loading') {
    return html`<div class="empty loading" part="empty" role="status">
        <svg class="mark" viewBox="0 0 32 32" aria-hidden="true">
          <rect x="3" y="3" width="26" height="26" rx="5" fill="none" stroke="currentColor" stroke-width="2" />
          <rect class="core" x="11" y="11" width="10" height="10" rx="1.5" fill="currentColor" />
        </svg>
        <p>${t('editor.loading')}</p>
      </div>`;
  }
  return html`<div
      class="empty ${dragover ? 'dragover' : ''}"
      part="empty"
      @dragover=${(e: DragEvent) => {
        e.preventDefault();
        setDragover(true);
      }}
      @dragleave=${() => {
        setDragover(false);
      }}
      @drop=${(e: DragEvent) => {
        e.preventDefault();
        setDragover(false);
        onFiles(e.dataTransfer?.files ?? null);
      }}
    >
      <p>${t('editor.empty')}</p>
      <label>
        <input class="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp" @change=${(e: Event) => onFiles((e.target as HTMLInputElement).files)} />
        <sealpixel-button variant="primary" @click=${(e: Event) => ((e.currentTarget as HTMLElement).previousElementSibling as HTMLInputElement).click()}>
          ${t('editor.choose')}
        </sealpixel-button>
      </label>
    </div>`;
}
