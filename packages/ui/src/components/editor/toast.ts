import { html, nothing, type TemplateResult } from 'lit';

/** Brief confirmation over the stage. `hash` is empty when there is no result to name. */
export function renderToast(
  toast: { text: string; hash: string } | null,
  dismiss: () => void,
): TemplateResult | typeof nothing {
  return toast
    ? html`<div class="toast" part="toast" data-testid="toast" @click=${() => {
        dismiss();
      }}>
                <span>${toast.text}</span>
                ${toast.hash ? html`<code>${toast.hash}</code>` : nothing}
              </div>`
    : nothing;
}

/** A byte count for people: B, KB or MB. */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
