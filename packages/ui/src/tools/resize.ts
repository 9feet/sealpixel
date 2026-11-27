import { RESIZE_DEFAULT_OPTIONS, type ResizeOptions } from '@sealpixel/plugins';
import { html, nothing } from 'lit';
import { icons } from '../icons.js';
import type { UiTool, UiToolContext } from '../tool.js';
import { opId } from './finetune.js';
import { toolState } from './instance-state.js';

/**
 * The size the resize stage receives: the image after crop, turn and every
 * other stage before it, in logical pixels. A linked resize keeps this aspect,
 * not the source's, because a crop or a quarter turn changes it. The source
 * size stands in until the first preview has a geometry.
 */
function resizeInput(ctx: UiToolContext): { width: number; height: number } | null {
  const geometry = ctx.stage.geometry;
  if (geometry) {
    return geometry.stages.find((s) => s.name === 'resize')?.logicalIn ?? geometry.logicalOut;
  }
  return ctx.state.source;
}

/** Whether the two dimensions move together. Kept across panel renders, per editor. */
const createResizeState = (): { linked: boolean } => ({ linked: true });

export const resizeTool: UiTool = {
  id: 'resize',
  icon: icons.resize,
  label: 'tool.resize',
  panel: (ctx: UiToolContext) => {
    const target = (
      ctx.document as unknown as {
        resize: {
          target: {
            width: number | null;
            height: number | null;
            fit: string;
            upscale: boolean;
          } | null;
        };
      }
    ).resize.target;
    const options = ctx.options<ResizeOptions>('resize') ?? RESIZE_DEFAULT_OPTIONS;
    const state = toolState(ctx, createResizeState);
    const commit = (patch: Record<string, unknown>) =>
      ctx.dispatch({
        type: 'resize.set',
        id: opId(),
        ...(target === null ? { fit: options.defaultFit } : {}),
        ...patch,
      });
    const num = (e: Event) => {
      const v = (e.target as HTMLInputElement).value.trim();
      return v === '' ? null : Math.max(1, Math.round(Number(v)));
    };
    const input = resizeInput(ctx);
    const ratio = input && input.width > 0 ? input.height / input.width : 1;
    /**
     * With the link closed the two fields are one measurement: typing either
     * side writes both, so the log carries the size that will be rendered
     * rather than one number and a rule for finding the other.
     */
    const setWidth = (w: number | null) =>
      commit(
        state.linked && w !== null
          ? { width: w, height: Math.max(1, Math.round(w * ratio)) }
          : { width: w },
      );
    const setHeight = (h: number | null) =>
      commit(
        state.linked && h !== null
          ? { width: Math.max(1, Math.round(h / ratio)), height: h }
          : { height: h },
      );
    // The resting value is the size that comes out without a resize, so a
    // field never sits empty saying nothing about what will come out.
    const shownWidth = target?.width ?? input?.width ?? null;
    const shownHeight = target?.height ?? input?.height ?? null;
    const derived = (own: number | null | undefined) => (own == null ? 'derived' : '');
    return html`
      <div class="rows">
        <div class="field">
          <span>${ctx.t('resize.size')}</span>
          <div class="dims">
            <input class=${derived(target?.width)} data-field="width" type="number" min="1" max=${options.max?.width ?? nothing} inputmode="numeric" aria-label=${ctx.t('resize.width')} .value=${shownWidth?.toString() ?? ''} @change=${(e: Event) => setWidth(num(e))} />
            <sealpixel-button
              variant="ghost"
              data-action="link"
              ?pressed=${state.linked}
              .label=${ctx.t(state.linked ? 'resize.linked' : 'resize.unlinked')}
              @click=${() => {
                state.linked = !state.linked;
                ctx.refresh();
              }}
              >${state.linked ? icons.link : icons.linkOff}</sealpixel-button
            >
            <input class=${derived(target?.height)} data-field="height" type="number" min="1" max=${options.max?.height ?? nothing} inputmode="numeric" aria-label=${ctx.t('resize.height')} .value=${shownHeight?.toString() ?? ''} @change=${(e: Event) => setHeight(num(e))} />
          </div>
        </div>
        ${
          // A closed link never squeezes the image, so there is nothing for a
          // fit mode to decide.
          state.linked
            ? nothing
            : html`<label class="field">
                <span>${ctx.t('resize.fit')}</span>
                <select data-field="fit" .value=${target?.fit ?? options.defaultFit} @change=${(e: Event) => commit({ fit: (e.target as HTMLSelectElement).value })}>
                  ${options.fits.map((f) => html`<option value=${f} ?selected=${(target?.fit ?? options.defaultFit) === f}>${ctx.t(`resize.fit.${f}`)}</option>`)}
                </select>
              </label>`
        }
        ${
          options.upscale
            ? html`<label class="field check">
                <input data-field="upscale" type="checkbox" .checked=${target?.upscale ?? false} @change=${(e: Event) => commit({ upscale: (e.target as HTMLInputElement).checked })} />
                <span>${ctx.t('resize.upscale')}</span>
              </label>`
            : nothing
        }
        <sealpixel-button variant="ghost" data-action="reset" ?disabled=${target === null} .label=${ctx.t('resize.clear')} @click=${() => ctx.dispatch({ type: 'resize.clear', id: opId() })}>
          ${ctx.t('resize.clear')}
        </sealpixel-button>
      </div>
      ${
        options.presets.length > 0
          ? html`<div class="strip choice" role="group" aria-label=${ctx.t('resize.presets')}>
              ${options.presets.map(
                (p) =>
                  html`<sealpixel-button data-preset=${p.label} variant="ghost" ?pressed=${target?.width === (p.width ?? null) && target?.height === (p.height ?? null)} @click=${() => commit({ width: p.width ?? null, height: p.height ?? null })}>${p.label}</sealpixel-button>`,
              )}
            </div>`
          : nothing
      }
    `;
  },
};
