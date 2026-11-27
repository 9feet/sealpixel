import type { Rect } from '@sealpixel/core';
import { type SVGTemplateResult, svg } from 'lit';
import { focusEditor } from './keys.js';

export interface HandleSpec {
  /** Icon path on the 24 px grid, drawn with `stroke`. */
  path: string;
  label: string;
  /** CSS colour of the icon stroke. */
  color: string;
  /** `data-action` value, so tests and hosts can find the button. */
  action: string;
  onActivate: () => void;
}

/**
 * A row of round buttons floating above an element in a tool overlay, sized
 * through `zoom` so they stay 32 px on screen. They move below the element
 * when the image edge leaves no room above. Enter and Space trigger them from
 * the keyboard. `deleteHandle` is the one-button ancestor of this.
 */
export function handleRow(
  box: Rect,
  stage: { width: number; height: number; zoom: number },
  handles: readonly HandleSpec[],
): SVGTemplateResult {
  const { zoom, width: W, height: H } = stage;
  const r = 16 / zoom;
  const gap = 10 / zoom;
  const step = r * 2 + 6 / zoom;
  const total = step * handles.length - 6 / zoom;
  const startX = clamp(box.x + box.width / 2 - total / 2 + r, r, Math.max(r, W - total + r));
  let cy = box.y - gap - r;
  if (cy - r < 0) cy = Math.min(box.y + box.height + gap + r, H - r);
  const stop = (e: Event) => {
    e.stopPropagation();
    e.preventDefault();
  };
  return svg`${handles.map((h, i) => {
    const act = (e: Event) => {
      e.stopPropagation();
      // The row goes with the element: a keyboard press hands focus to the
      // editor first, so Tab does not start over from the top of the page.
      const g = e.currentTarget as Element;
      if (g.matches(':focus')) focusEditor(g);
      h.onActivate();
    };
    return svg`<g data-interactive data-action=${h.action} role="button" tabindex="0" aria-label=${h.label}
        transform=${`translate(${startX + i * step} ${cy})`} style="cursor:pointer"
        @pointerdown=${stop} @click=${act}
        @keydown=${(e: KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') act(e);
        }}>
      <circle r=${r} fill="var(--sealpixel-color-surface)" stroke="var(--sealpixel-color-border)" stroke-width=${1 / zoom} />
      <g transform=${`scale(${1 / zoom}) translate(-9 -9) scale(0.75)`} fill="none" stroke=${h.color} stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d=${h.path} /></g>
    </g>`;
  })}`;
}

/** Check mark and cross on the 24 px grid. */
export const CHECK_PATH = 'M4 12.5l5 5L20 7';
export const CROSS_PATH = 'M6 6l12 12M18 6L6 18';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
