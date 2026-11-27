import type { Rect } from '@sealpixel/core';
import { type SVGTemplateResult, svg } from 'lit';
import { TRASH_PATH } from '../icons.js';
import { focusEditor } from './keys.js';

/**
 * A trash button floating above a selected element, rendered inside a tool
 * overlay in image pixel coordinates. It is sized through `zoom`, so it stays
 * 32 px on screen at every zoom level, and moves below the element when the
 * image edge leaves no room above. Enter and Space trigger it from the keyboard.
 */
export function deleteHandle(
  box: Rect,
  stage: { width: number; height: number; zoom: number },
  label: string,
  onDelete: () => void,
): SVGTemplateResult {
  const { zoom, width: W, height: H } = stage;
  const r = 16 / zoom;
  const gap = 10 / zoom;
  const cx = clamp(box.x + box.width / 2, r, W - r);
  let cy = box.y - gap - r;
  if (cy - r < 0) cy = Math.min(box.y + box.height + gap + r, H - r);
  const stop = (e: Event) => {
    e.stopPropagation();
    e.preventDefault();
  };
  const act = (e: Event) => {
    e.stopPropagation();
    // The button goes with the element: a keyboard press hands focus to the
    // editor first, so Tab does not start over from the top of the page.
    const g = e.currentTarget as Element;
    if (g.matches(':focus')) focusEditor(g);
    onDelete();
  };
  return svg`<g data-interactive data-action="delete" role="button" tabindex="0" aria-label=${label}
      transform=${`translate(${cx} ${cy})`} style="cursor:pointer"
      @pointerdown=${stop} @click=${act}
      @keydown=${(e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') act(e);
      }}>
    <circle r=${r} fill="var(--sealpixel-color-surface)" stroke="var(--sealpixel-color-border)" stroke-width=${1 / zoom} />
    <g transform=${`scale(${1 / zoom}) translate(-9 -9) scale(0.75)`} fill="none" stroke="var(--sealpixel-color-danger)" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d=${TRASH_PATH} /></g>
  </g>`;
}

/** Axis-aligned box around normalized points. */
export function pointsBox(points: readonly (readonly [number, number])[]): Rect {
  let x0 = 1;
  let y0 = 1;
  let x1 = 0;
  let y1 = 0;
  for (const [x, y] of points) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return { x: x0, y: y0, width: Math.max(0, x1 - x0), height: Math.max(0, y1 - y0) };
}

/** Normalized rect to image pixels. */
export function toPx(r: Rect, W: number, H: number): Rect {
  return { x: r.x * W, y: r.y * H, width: r.width * W, height: r.height * H };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
