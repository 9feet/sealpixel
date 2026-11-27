import type { Color } from '@sealpixel/core';
import { colorFromHex, FRAME_DEFAULT_OPTIONS, type FrameOptions } from '@sealpixel/plugins';
import { html, nothing } from 'lit';
import { icons } from '../icons.js';
import type { UiTool, UiToolContext } from '../tool.js';
import { opId } from './finetune.js';

interface FrameDoc {
  frame: {
    style: 'solid' | 'inset' | 'polaroid';
    color: Color;
    thickness: number;
    radius: number;
  } | null;
}

const hex = (c: Color) =>
  `#${[c[0], c[1], c[2]]
    .map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

export const frameTool: UiTool = {
  id: 'frame',
  icon: icons.frame,
  label: 'tool.frame',
  panel: (ctx: UiToolContext) => {
    const frame = (ctx.document as unknown as { frame: FrameDoc }).frame.frame;
    const options = ctx.options<FrameOptions>('frame') ?? FRAME_DEFAULT_OPTIONS;
    const set = (patch: Record<string, unknown>) =>
      ctx.dispatch({
        type: 'frame.set',
        id: opId(),
        // A new frame starts from the configured defaults, then applies the patch.
        ...(frame === null
          ? { ...options.defaults, color: colorFromHex(options.defaults.color) }
          : {}),
        ...patch,
      });
    const sourceMax = Math.max(
      8,
      Math.round(Math.min(ctx.state.source?.width ?? 400, ctx.state.source?.height ?? 400) / 4),
    );
    // Thickness is configuration (`defaults.thickness`); only the radius has a control.
    const r = options.radiusRange;
    const maxRadius = Math.min(r.max, sourceMax * 2);
    return html`
      <div class="row choice" role="group" aria-label=${ctx.t('frame.style')}>
        <div class="group">
        <sealpixel-button data-style="none" ?pressed=${frame === null} @click=${() => ctx.dispatch({ type: 'frame.clear', id: opId() })}>${ctx.t('frame.none')}</sealpixel-button>
        ${options.styles.map(
          (s) =>
            html`<sealpixel-button data-style=${s} ?pressed=${frame?.style === s} @click=${() => set({ style: s })}>${ctx.t(`frame.style.${s}`)}</sealpixel-button>`,
        )}
      </div>
      </div>
      ${
        frame
          ? html`
            <div class="rows">
            <label class="field"><span>${ctx.t('frame.color')}</span>
              ${
                options.palette.length > 0
                  ? html`<div class="swatches" role="group" aria-label=${ctx.t('frame.color')}>
                    ${options.palette.map((h) => html`<button type="button" class="swatch" data-swatch=${h} style=${`background:${h}`} aria-label=${h} aria-pressed=${hex(frame.color) === h.slice(0, 7) ? 'true' : 'false'} @click=${() => set({ color: colorFromHex(h) })}></button>`)}
                  </div>`
                  : nothing
              }
              ${
                // With enforce, the palette alone is the control: a free colour would be rejected.
                !options.enforce || options.palette.length === 0
                  ? html`<input data-field="color" type="color" .value=${hex(frame.color)} @change=${(e: Event) => set({ color: colorFromHex((e.target as HTMLInputElement).value) })} />`
                  : nothing
              }</label>
            <sealpixel-stepper data-param="radius" .label=${ctx.t('frame.radius')} .value=${frame.radius} .min=${r.min} .max=${maxRadius} .step=${r.step} unit="px" @commit=${(e: CustomEvent<number>) => set({ radius: e.detail })}></sealpixel-stepper>
            </div>`
          : null
      }
    `;
  },
};
