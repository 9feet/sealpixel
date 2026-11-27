import {
  FINETUNE_DEFAULT_OPTIONS,
  type FinetuneControl,
  type FinetuneOptions,
  finetuneRange,
} from '@sealpixel/plugins';
import { html, nothing } from 'lit';
import { icons } from '../icons.js';
import type { UiTool, UiToolContext } from '../tool.js';
import { toolState } from './instance-state.js';

type Params = {
  [K in
    | 'brightness'
    | 'contrast'
    | 'saturation'
    | 'exposure'
    | 'gamma'
    | 'clarity'
    | 'vignette']: number;
};

const SLIDERS: { key: keyof Params; min: number; max: number; step: number }[] = [
  { key: 'brightness', min: -1, max: 1, step: 0.01 },
  { key: 'contrast', min: -1, max: 1, step: 0.01 },
  { key: 'saturation', min: -1, max: 1, step: 0.01 },
  { key: 'exposure', min: -3, max: 3, step: 0.01 },
  { key: 'gamma', min: 0.1, max: 4, step: 0.01 },
  { key: 'clarity', min: -1, max: 1, step: 0.01 },
  { key: 'vignette', min: -1, max: 1, step: 0.01 },
];

/** Cheap CSS approximation of the tonal parameters for tier-A previews. */
export function finetuneCss(p: Params): string {
  const parts: string[] = [];
  if (p.exposure !== 0) parts.push(`brightness(${2 ** p.exposure})`);
  if (p.brightness !== 0) parts.push(`brightness(${1 + p.brightness * 0.5})`);
  if (p.contrast !== 0) parts.push(`contrast(${1 + p.contrast})`);
  if (p.saturation !== 0) parts.push(`saturate(${1 + p.saturation})`);
  return parts.join(' ');
}

/** The one parameter the bottom bar is showing, per editor. */
const createFinetuneState = (): { selected: keyof Params } => ({ selected: 'brightness' });

/** The value that means "untouched", which is also where the dial detents. */
const neutral = (key: keyof Params) => (key === 'gamma' ? 1 : 0);

export const finetuneTool: UiTool = {
  id: 'finetune',
  icon: icons.finetune,
  label: 'tool.finetune',
  panel: (ctx: UiToolContext) => {
    const doc = (ctx.document as unknown as { finetune: Params }).finetune;
    const options = ctx.options<FinetuneOptions>('finetune') ?? FINETUNE_DEFAULT_OPTIONS;
    const sliders = options.controls.map((key: FinetuneControl) => ({
      key,
      ...finetuneRange(options, key),
    }));
    const state = toolState(ctx, createFinetuneState);
    if (!options.controls.includes(state.selected)) {
      state.selected = options.controls[0] ?? 'brightness';
    }
    const active = sliders.find((s) => s.key === state.selected);
    // One dial above the chips at every width. The bar is the same shape on a
    // phone and on a desktop, so the control never moves between them, and a
    // parameter the user has touched is marked so the stack stays readable
    // while only one of them is on screen.
    return html`
      ${
        active
          ? html`<sealpixel-slider
              data-param=${active.key}
              .label=${ctx.t(`finetune.${active.key}`)}
              .value=${doc[active.key]}
              .min=${active.min}
              .max=${active.max}
              .step=${active.step}
              .detent=${neutral(active.key)}
              @slide=${(e: CustomEvent<number>) => ctx.hint({ filter: finetuneCss({ ...doc, [active.key]: e.detail }) })}
              @commit=${(e: CustomEvent<number>) => {
                ctx.hint(null);
                ctx.dispatch({
                  type: 'finetune.set',
                  id: opId(),
                  params: { [active.key]: e.detail },
                });
              }}
            ></sealpixel-slider>`
          : nothing
      }
      <div class="strip chips choice" role="group" aria-label=${ctx.t('tool.finetune')}>
        ${sliders.map(
          (s) => html`<sealpixel-button
            variant="ghost"
            data-chip=${s.key}
            ?pressed=${s.key === state.selected}
            .label=${ctx.t(`finetune.${s.key}`)}
            @click=${() => {
              state.selected = s.key;
              ctx.refresh();
            }}
            >${ctx.t(`finetune.${s.key}`)}${doc[s.key] !== neutral(s.key) ? ' •' : ''}</sealpixel-button
          >`,
        )}
        <span class="divider" aria-hidden="true"></span>
        <sealpixel-button
          variant="ghost"
          data-action="reset"
          .label=${ctx.t('finetune.reset')}
          @click=${() => ctx.dispatch({ type: 'finetune.reset', id: opId() })}
          >${ctx.t('finetune.reset')}</sealpixel-button
        >
      </div>
    `;
  },
};

/** Unique op id: time-ordered, collision-safe enough for a single client. */
export function opId(): string {
  const rnd = Math.random().toString(36).slice(2, 8);
  return `${Date.now().toString(36)}-${rnd}`;
}
