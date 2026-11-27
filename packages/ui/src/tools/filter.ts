import {
  canonicalJson,
  type EditLog,
  type RgbaBuffer,
  type SessionState,
  type SourceDescriptor,
} from '@sealpixel/core';
import {
  type ColorMatrix,
  FILTER_DEFAULT_OPTIONS,
  type FilterOptions,
  presetLabelKey,
  presetMatrix,
  presetName,
} from '@sealpixel/plugins';
import { html, nothing } from 'lit';
import { icons } from '../icons.js';
import type { UiTool, UiToolContext } from '../tool.js';
import { opId } from './finetune.js';
import { toolState } from './instance-state.js';

interface FilterDoc {
  preset: string | null;
  matrix: ColorMatrix | null;
  strength: number;
}

/** Leaves the image as it is, so the "none" tile shows the real source. */
const IDENTITY: ColorMatrix = [
  [1, 0, 0, 0, 0],
  [0, 1, 0, 0, 0],
  [0, 0, 1, 0, 0],
  [0, 0, 0, 1, 0],
];

const sameMatrix = (a: ColorMatrix | null, b: ColorMatrix) =>
  a !== null &&
  a.every((row, i) => row.every((v, j) => Math.abs(v - (b[i] as number[])[j]!) < 1e-9));

/**
 * The image every thumbnail is drawn from: the current log with the filter
 * taken out. Rendering the tiles from the stage preview instead would push
 * each preset through whichever preset is already chosen, so picking Sepia
 * turned every other tile sepia too and "None" stopped meaning none.
 *
 * Keyed by the loaded source and the rest of the log, so a new image, a crop
 * or a finetune invalidates it while changing the filter does not. Without the
 * source in the key, a new image with the same log showed the old thumbnails.
 */
const withoutFilter = (log: EditLog): EditLog => ({
  ...log,
  ops: log.ops.filter((op) => !op.type.startsWith('filter.')),
});

/**
 * A number per loaded source. The session sets a new source object on every
 * load, so two images with the same id and no hash still get different keys.
 */
const loads = new WeakMap<object, number>();
let lastLoad = 0;
const loadNumber = (source: SourceDescriptor | null): number => {
  if (!source) return 0;
  let n = loads.get(source);
  if (n === undefined) {
    n = ++lastLoad;
    loads.set(source, n);
  }
  return n;
};

const baseKey = (state: SessionState): string =>
  `${loadNumber(state.source)}:${canonicalJson(withoutFilter(state.history.log).ops)}`;

/** The base image, the key of the render in flight and the thumbnails, per editor. */
interface FilterState {
  base: { key: string; image: RgbaBuffer } | null;
  basePending: string | null;
  thumbCache: Map<string, string>;
}
const createFilterState = (): FilterState => ({
  base: null,
  basePending: null,
  thumbCache: new Map(),
});

/**
 * Returns the unfiltered image for this log, rendering it once per key. While
 * a render is in flight the caller gets nothing and the tiles stay flat; the
 * refresh lands a moment later.
 */
function baseImage(ctx: UiToolContext): RgbaBuffer | null {
  const state = toolState(ctx, createFilterState);
  const { log } = ctx.state.history;
  const key = baseKey(ctx.state);
  if (state.base?.key === key) return state.base.image;
  // No filter in the log means the stage already shows the unfiltered image.
  if (log.ops.every((op) => !op.type.startsWith('filter.'))) {
    const image = ctx.state.preview?.image ?? null;
    if (image) state.base = { key, image };
    return image;
  }
  if (state.basePending === key) return null;
  state.basePending = key;
  ctx.session
    .renderDetached(withoutFilter)
    .then((image) => {
      state.base = { key, image };
      ctx.refresh();
    })
    .catch(() => {})
    .finally(() => {
      if (state.basePending === key) state.basePending = null;
    });
  return null;
}

/** Thumbnails: the base image downsampled and pushed through a matrix. */
function thumbnail(
  thumbCache: Map<string, string>,
  image: RgbaBuffer,
  version: string,
  name: string,
  matrix: ColorMatrix,
): string {
  const key = `${version}:${name}`;
  const hit = thumbCache.get(key);
  if (hit) return hit;
  if (thumbCache.size > 64) thumbCache.clear();
  // Rendered wider than the tile so an 84 px thumbnail is not an upscale.
  const w = 96;
  const h = Math.max(1, Math.round((image.height / image.width) * w));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const out = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const sy = Math.floor((y / h) * image.height);
    for (let x = 0; x < w; x++) {
      const sx = Math.floor((x / w) * image.width);
      const si = (sy * image.width + sx) * 4;
      const r = image.data[si]! / 255;
      const g = image.data[si + 1]! / 255;
      const b = image.data[si + 2]! / 255;
      const a = image.data[si + 3]! / 255;
      const di = (y * w + x) * 4;
      for (let c = 0; c < 4; c++) {
        const m = matrix[c]!;
        const v = m[0]! * r + m[1]! * g + m[2]! * b + m[3]! * a + m[4]!;
        out.data[di + c] = Math.max(0, Math.min(255, Math.round(v * 255)));
      }
    }
  }
  ctx.putImageData(out, 0, 0);
  const url = canvas.toDataURL('image/png');
  thumbCache.set(key, url);
  return url;
}

export const filterTool: UiTool = {
  id: 'filter',
  icon: icons.filter,
  label: 'tool.filter',
  panel: (ctx: UiToolContext) => {
    const doc = (ctx.document as unknown as { filter: FilterDoc }).filter;
    const options = ctx.options<FilterOptions>('filter') ?? FILTER_DEFAULT_OPTIONS;
    const strength = doc.preset === null ? options.defaultStrength : doc.strength;
    const select = (preset: string | null) => {
      if (preset === null) {
        ctx.dispatch({ type: 'filter.set', id: opId(), preset: null });
        return;
      }
      const option = options.presets.find((p) => presetName(p) === preset);
      if (!option) return;
      ctx.dispatch(
        typeof option === 'string'
          ? { type: 'filter.set', id: opId(), preset, strength }
          : { type: 'filter.set', id: opId(), preset: 'custom', matrix: option.matrix, strength },
      );
    };
    const pressed = (p: FilterOptions['presets'][number]) =>
      typeof p === 'string'
        ? doc.preset === p
        : doc.preset === 'custom' && sameMatrix(doc.matrix, p.matrix);
    const label = (p: FilterOptions['presets'][number]) => {
      const { key, literal } = presetLabelKey(p);
      return literal ?? ctx.t(key);
    };
    const source = options.thumbnails ? baseImage(ctx) : null;
    const { thumbCache } = toolState(ctx, createFilterState);
    const sourceKey = source ? baseKey(ctx.state) : '';
    // The untouched image sits in its own group. It is not one preset among
    // the others; it is what every preset is being compared against, and a gap
    // says that faster than a label can.
    const tile = (
      name: string,
      text: string,
      isPressed: boolean,
      matrix: ColorMatrix | null,
      onClick: () => void,
    ) => html`<sealpixel-button
      variant="ghost"
      data-preset=${name}
      ?pressed=${isPressed}
      .label=${text}
      @click=${onClick}
      >${
        source && matrix
          ? html`<img class="thumb" alt="" src=${thumbnail(thumbCache, source, sourceKey, name, matrix)} /><span>${text}</span>`
          : text
      }</sealpixel-button
    >`;
    return html`
      <div class=${source ? 'strip tiles choice' : 'strip choice'} role="group" aria-label=${ctx.t('tool.filter')}>
        ${tile('none', ctx.t('filter.none'), doc.preset === null, IDENTITY, () => select(null))}
        <span class="divider" aria-hidden="true"></span>
        ${options.presets.map((p) =>
          tile(presetName(p), label(p), pressed(p), presetMatrix(p), () => select(presetName(p))),
        )}
      </div>
      ${
        options.strength
          ? html`<sealpixel-slider
              data-param="strength"
              .label=${ctx.t('filter.strength')}
              .value=${doc.strength}
              .min=${options.strengthRange.min}
              .max=${options.strengthRange.max}
              .step=${options.strengthRange.step}
              ?disabled=${doc.preset === null}
              @commit=${(e: CustomEvent<number>) =>
                ctx.dispatch({
                  type: 'filter.set',
                  id: opId(),
                  preset: doc.preset,
                  ...(doc.preset === 'custom' && doc.matrix ? { matrix: doc.matrix } : {}),
                  strength: e.detail,
                })}
            ></sealpixel-slider>`
          : nothing
      }
    `;
  },
};
