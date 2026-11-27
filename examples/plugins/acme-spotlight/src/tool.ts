import { html, svg } from 'lit';
import { DEFAULT_SPOT, type SpotlightDoc } from './index.js';

interface Ctx {
  document: Record<string, unknown>;
  dispatch: (op: { type: string; id: string; [k: string]: unknown }) => void;
  refresh: () => void;
  stage: {
    width: number;
    height: number;
    zoom: number;
    toImage: (x: number, y: number) => { x: number; y: number };
  };
}

const opId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
let live: { cx: number; cy: number } | null = null;

/** Panel: dim slider. Overlay: draggable ellipse in image coordinates. */
export const spotlightTool = {
  id: 'acme.spotlight',
  icon: '◎',
  label: 'Spotlight',
  panel: (ctx: Ctx) => {
    const spot = (ctx.document['acme.spotlight'] as SpotlightDoc).spot;
    return html`
      ${
        spot
          ? html`<sealpixel-slider data-param="dim" .label=${'Darken outside'} .value=${spot.dim} .min=${0} .max=${1} .step=${0.01} @commit=${(e: CustomEvent<number>) => ctx.dispatch({ type: 'acme.spotlight.set', id: opId(), dim: e.detail })}></sealpixel-slider>
            <sealpixel-button variant="ghost" data-action="clear" @click=${() => ctx.dispatch({ type: 'acme.spotlight.clear', id: opId() })}>Remove spotlight</sealpixel-button>`
          : html`<sealpixel-button variant="primary" data-action="add" @click=${() => ctx.dispatch({ type: 'acme.spotlight.set', id: opId(), ...DEFAULT_SPOT })}>Add spotlight</sealpixel-button>`
      }
    `;
  },
  overlay: (ctx: Ctx) => {
    const spot = (ctx.document['acme.spotlight'] as SpotlightDoc).spot;
    const { width: W, height: H, zoom } = ctx.stage;
    if (!spot || !W || !H) return svg``;
    const c = live ?? { cx: spot.cx, cy: spot.cy };
    const down = (e: PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      const start = ctx.stage.toImage(e.clientX, e.clientY);
      const move = (ev: PointerEvent) => {
        const p = ctx.stage.toImage(ev.clientX, ev.clientY);
        live = {
          cx: Math.min(1, Math.max(0, spot.cx + (p.x - start.x) / W)),
          cy: Math.min(1, Math.max(0, spot.cy + (p.y - start.y) / H)),
        };
        ctx.refresh();
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        const final = live;
        live = null;
        if (final)
          ctx.dispatch({ type: 'acme.spotlight.set', id: opId(), cx: final.cx, cy: final.cy });
        ctx.refresh();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    };
    return svg`<ellipse data-interactive data-spot cx=${c.cx * W} cy=${c.cy * H} rx=${spot.rx * W} ry=${spot.ry * H} fill="rgba(255,255,255,0.05)" stroke="white" stroke-width=${1.5 / zoom} stroke-dasharray=${`${4 / zoom} ${3 / zoom}`} style="cursor:move" @pointerdown=${down} />`;
  },
};
