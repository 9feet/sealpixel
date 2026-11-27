import type { Color } from '@sealpixel/core';
import { WATERMARK_DEFAULT_OPTIONS, type WatermarkOptions } from '@sealpixel/plugins';
import { html, nothing } from 'lit';
import { icons } from '../icons.js';
import type { UiTool, UiToolContext } from '../tool.js';
import { opId } from './finetune.js';

type Anchor = 'tl' | 'tc' | 'tr' | 'cl' | 'c' | 'cr' | 'bl' | 'bc' | 'br';
type Source =
  | { kind: 'asset'; asset: string }
  | { kind: 'text'; text: string; font: string; color: Color };
interface WatermarkDoc {
  watermark: {
    source: Source;
    anchor: Anchor;
    margin: number;
    scale: number;
    opacity: number;
    tile: { gapX: number; gapY: number; rotation: number } | null;
  } | null;
}

const ANCHORS: Anchor[] = ['tl', 'tc', 'tr', 'cl', 'c', 'cr', 'bl', 'bc', 'br'];
const hex = (c: Color) =>
  `#${[c[0], c[1], c[2]]
    .map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
const fromHex = (h: string, a = 1): Color => [
  Number.parseInt(h.slice(1, 3), 16) / 255,
  Number.parseInt(h.slice(3, 5), 16) / 255,
  Number.parseInt(h.slice(5, 7), 16) / 255,
  a,
];

export const watermarkTool: UiTool = {
  id: 'watermark',
  icon: icons.watermark,
  label: 'tool.watermark',
  panel: (ctx: UiToolContext) => {
    const wm = (ctx.document as unknown as { watermark: WatermarkDoc }).watermark.watermark;
    const set = (patch: Record<string, unknown>) =>
      ctx.dispatch({ type: 'watermark.set', id: opId(), ...patch });
    const text = wm?.source.kind === 'text' ? wm.source : null;
    const options = ctx.options<WatermarkOptions>('watermark') ?? WATERMARK_DEFAULT_OPTIONS;
    const declared = options.image
      ? [
          ...(ctx.session.registry.byId.get('watermark')?.assets ?? []),
          ...(ctx.session.registry.byId.get('sticker')?.assets ?? []),
          ...(ctx.state.history.log.assets ?? []),
        ]
      : [];
    const fonts = ctx.session.registry.byId.get('annotate')?.assets ?? [];
    const defaultFont = fonts[0]?.id ?? 'font.roboto';
    const d = options.defaults;
    const fresh =
      wm === null
        ? {
            ...(d.anchor ? { anchor: d.anchor } : {}),
            ...(d.margin !== undefined ? { margin: d.margin } : {}),
            ...(d.scale !== undefined ? { scale: d.scale } : {}),
            ...(d.opacity !== undefined ? { opacity: d.opacity } : {}),
            ...(d.tile !== undefined ? { tile: d.tile } : {}),
          }
        : {};
    const anchors = ANCHORS.filter((a) => options.anchors.includes(a));
    if (options.lock) {
      return html`<p class="hint" data-locked>${ctx.t('watermark.locked')}</p>`;
    }
    return html`
      <div class="row choice">
        ${
          options.text
            ? html`<sealpixel-button data-source="text" ?pressed=${text !== null} @click=${() => set({ ...fresh, source: { kind: 'text', text: text?.text ?? ctx.t('watermark.defaultText'), font: text?.font ?? defaultFont, color: text?.color ?? [1, 1, 1, 1] } })}>${ctx.t('watermark.text')}</sealpixel-button>`
            : nothing
        }
        ${declared.map((a) => html`<sealpixel-button data-source=${a.id} ?pressed=${wm?.source.kind === 'asset' && wm.source.asset === a.id} @click=${() => set({ ...fresh, source: { kind: 'asset', asset: a.id } })}>${(a as { label?: string }).label ?? a.id.replace(/^(sticker|asset|watermark)\./, '')}</sealpixel-button>`)}
        ${wm ? html`<sealpixel-button data-action="clear" variant="ghost" @click=${() => ctx.dispatch({ type: 'watermark.clear', id: opId() })}>${ctx.t('watermark.clear')}</sealpixel-button>` : null}
      </div>
      ${
        wm
          ? html`
            <div class="rows">
              ${
                text
                  ? html`<label class="field"><span>${ctx.t('watermark.textValue')}</span><input data-field="text" type="text" .value=${text.text} @change=${(e: Event) => set({ source: { ...text, text: (e.target as HTMLInputElement).value || ' ' } })} /></label>
                    <label class="field"><span>${ctx.t('watermark.color')}</span><input data-field="color" type="color" .value=${hex(text.color)} @change=${(e: Event) => set({ source: { ...text, color: fromHex((e.target as HTMLInputElement).value) } })} /></label>`
                  : null
              }
              <label class="field">
                <span>${ctx.t('watermark.anchor')}</span>
                <select
                  data-field="anchor"
                  ?disabled=${wm.tile !== null}
                  @change=${(e: Event) => set({ anchor: (e.target as HTMLSelectElement).value as Anchor })}
                >
                  ${anchors.map((a) => html`<option data-anchor=${a} value=${a} ?selected=${wm.anchor === a}>${ANCHOR_GLYPH[a]} ${ctx.t(`watermark.anchor.${a}`)}</option>`)}
                </select>
              </label>
              <sealpixel-slider data-param="scale" .label=${ctx.t('watermark.scale')} .value=${wm.scale} .min=${options.scaleRange.min} .max=${options.scaleRange.max} .step=${options.scaleRange.step} .format=${(v: number) => `${Math.round(v * 100)}%`} @commit=${(e: CustomEvent<number>) => set({ scale: e.detail })}></sealpixel-slider>
              ${
                // Tiling repeats the mark across the image, so there is no edge
                // to keep a margin from; the gap between repeats replaces it.
                wm.tile
                  ? html`<sealpixel-slider data-param="tile-rotation" .label=${ctx.t('watermark.tileRotation')} .value=${Number(((wm.tile.rotation * 180) / Math.PI).toFixed(0))} .min=${-90} .max=${90} .step=${1} .format=${(v: number) => `${v.toFixed(0)}°`} @commit=${(e: CustomEvent<number>) => set({ tile: { ...wm.tile, rotation: (e.detail * Math.PI) / 180 } })}></sealpixel-slider>
                    <sealpixel-stepper data-param="tile-gap" .label=${ctx.t('watermark.tileGap')} .value=${wm.tile.gapX} .min=${0} .max=${400} .step=${1} unit="px" @commit=${(e: CustomEvent<number>) => set({ tile: { ...wm.tile, gapX: e.detail, gapY: e.detail } })}></sealpixel-stepper>`
                  : html`<sealpixel-stepper data-param="margin" .label=${ctx.t('watermark.margin')} .value=${wm.margin} .min=${0} .max=${200} .step=${1} unit="px" @commit=${(e: CustomEvent<number>) => set({ margin: e.detail })}></sealpixel-stepper>`
              }
              <label class="field check">
                <input data-field="tile" type="checkbox" .checked=${wm.tile !== null} @change=${(e: Event) => set({ tile: (e.target as HTMLInputElement).checked ? { gapX: 24, gapY: 24, rotation: -0.4 } : null })} />
                <span>${ctx.t('watermark.tile')}</span>
              </label>
            </div>`
          : null
      }
    `;
  },
};

const ANCHOR_GLYPH: Record<Anchor, string> = {
  tl: '↖',
  tc: '↑',
  tr: '↗',
  cl: '←',
  c: '•',
  cr: '→',
  bl: '↙',
  bc: '↓',
  br: '↘',
};
