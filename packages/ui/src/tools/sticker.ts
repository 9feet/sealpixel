import type { Rect } from '@sealpixel/core';
import { STICKER_DEFAULT_OPTIONS, type StickerOptions } from '@sealpixel/plugins';
import { html, nothing, svg } from 'lit';
import { icons } from '../icons.js';
import type { UiTool, UiToolContext } from '../tool.js';
import { deleteHandle, toPx } from './delete-handle.js';
import { opId } from './finetune.js';
import { toolState } from './instance-state.js';
import { elementKeys, focusEditor, focusWhen } from './keys.js';

interface StickerItem {
  id: string;
  asset: string;
  rect: Rect;
  rotation: number;
  opacity: number;
  flipX: boolean;
  flipY: boolean;
}
interface StickerDoc {
  items: StickerItem[];
}

interface StickerState {
  selected: string | null;
  /** A move or scale in progress; `keys` when the arrow keys drive it, so a pointer drag is told apart. */
  drag: {
    id: string;
    rect: Rect;
    mode: 'move' | 'scale';
    start: [number, number];
    keys?: true;
  } | null;
  /** The sticker that takes keyboard focus on the next render: just added, or next after a deletion. */
  focusPending: string | null;
}
const createStickerState = (): StickerState => ({
  selected: null,
  drag: null,
  focusPending: null,
});

/**
 * Stickers live in crop space, so the normal (cropped) preview is the right
 * stage. Assets come from the plugin's declarations or from an upload, which
 * is registered on the session and recorded in the log.
 */
export const stickerTool: UiTool = {
  id: 'sticker',
  icon: icons.sticker,
  label: 'tool.sticker',
  deactivate: (ctx) => {
    const state = toolState(ctx, createStickerState);
    state.selected = null;
    state.drag = null;
    state.focusPending = null;
  },
  panel: (ctx: UiToolContext) => {
    const state = toolState(ctx, createStickerState);
    const doc = (ctx.document as unknown as { sticker: StickerDoc }).sticker;
    const options = ctx.options<StickerOptions>('sticker') ?? STICKER_DEFAULT_OPTIONS;
    const declared =
      options.library.length > 0
        ? options.library
        : (ctx.session.registry.byId.get('sticker')?.assets ?? []);
    const uploaded = options.upload ? (ctx.state.history.log.assets ?? []) : [];
    const full = options.max !== null && doc.items.length >= options.max;
    const labelOf = (a: { id: string; label?: string | undefined }) =>
      a.label ?? a.id.replace(/^sticker\./, '');
    const sel = doc.items.find((i) => i.id === state.selected) ?? null;
    const add = (asset: string) => {
      const id = opId();
      ctx.dispatch({
        type: 'sticker.add',
        id,
        asset,
        rect: { x: 0.35, y: 0.35, width: 0.3, height: 0.3 },
      });
      state.selected = id;
      state.focusPending = id;
    };
    const update = (patch: Partial<StickerItem>) =>
      sel && ctx.dispatch({ type: 'sticker.update', id: opId(), itemId: sel.id, ...patch });
    const upload = async (e: Event) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const bytes = new Uint8Array(await file.arrayBuffer());
      const decl = await ctx.session.addAsset(bytes, {
        id: `sticker.${file.name
          .replace(/\.[^.]+$/, '')
          .replace(/[^a-z0-9-]/gi, '-')
          .toLowerCase()}`,
      });
      add(decl.id);
    };
    return html`
      ${
        options.upload
          ? html`<label class="field">
        <span>${ctx.t('sticker.upload')}</span>
        <input data-field="upload" type="file" accept="image/png,image/jpeg,image/webp" ?disabled=${full} @change=${upload} />
      </label>`
          : nothing
      }
      ${
        declared.length + uploaded.length > 0
          ? html`<div class="grid choice" role="list" aria-label=${ctx.t('sticker.library')}>
            ${[...declared, ...uploaded].map((a) => html`<sealpixel-button role="listitem" data-asset=${a.id} ?disabled=${full} @click=${() => add(a.id)}>${labelOf(a)}</sealpixel-button>`)}
          </div>`
          : html`<p class="hint">${ctx.t('sticker.hint.empty')}</p>`
      }
      ${
        sel
          ? html`
            <sealpixel-slider data-param="rotation" .label=${ctx.t('sticker.rotation')} .value=${Number(((sel.rotation * 180) / Math.PI).toFixed(1))} .min=${-180} .max=${180} .step=${1} .format=${(v: number) => `${v.toFixed(0)}°`} @commit=${(e: CustomEvent<number>) => update({ rotation: (e.detail * Math.PI) / 180 })}></sealpixel-slider>
            <sealpixel-slider data-param="opacity" .label=${ctx.t('sticker.opacity')} .value=${sel.opacity} .min=${0} .max=${1} .step=${0.01} @commit=${(e: CustomEvent<number>) => update({ opacity: e.detail })}></sealpixel-slider>
            <div class="row">
              <sealpixel-button data-action="flip-x" ?pressed=${sel.flipX} @click=${() => update({ flipX: !sel.flipX })}>⇋</sealpixel-button>
              <sealpixel-button data-action="flip-y" ?pressed=${sel.flipY} @click=${() => update({ flipY: !sel.flipY })}>⇅</sealpixel-button>
            </div>
`
          : null
      }
    `;
  },
  overlay: (ctx: UiToolContext) => {
    const state = toolState(ctx, createStickerState);
    const doc = (ctx.document as unknown as { sticker: StickerDoc }).sticker;
    const { width: W, height: H, zoom } = ctx.stage;
    if (!W || !H) return svg``;
    const sw = 1.5 / zoom;
    const hr = 7 / zoom;
    const toN = (e: PointerEvent): [number, number] => {
      const p = ctx.stage.toImage(e.clientX, e.clientY);
      return [p.x / W, p.y / H];
    };
    const begin = (item: StickerItem, mode: 'move' | 'scale') => (e: PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      state.selected = item.id;
      // preventDefault above keeps the browser from focusing the sticker.
      if (mode === 'move') (e.currentTarget as SVGElement).focus({ preventScroll: true });
      const start = toN(e);
      state.drag = { id: item.id, rect: item.rect, mode, start };
      const move = (ev: PointerEvent) => {
        if (!state.drag) return;
        const q = toN(ev);
        const dx = q[0] - start[0];
        const dy = q[1] - start[1];
        state.drag.rect =
          mode === 'move'
            ? { ...item.rect, x: item.rect.x + dx, y: item.rect.y + dy }
            : {
                ...item.rect,
                width: Math.max(0.02, item.rect.width + dx),
                height: Math.max(0.02, item.rect.height + dy),
              };
        ctx.refresh();
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        const d = state.drag;
        state.drag = null;
        if (d && JSON.stringify(d.rect) !== JSON.stringify(item.rect)) {
          ctx.dispatch({ type: 'sticker.update', id: opId(), itemId: item.id, rect: d.rect });
        }
        ctx.refresh();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    };
    const selectedItem = doc.items.find((i) => i.id === state.selected) ?? null;
    return svg`
      <rect data-interactive x="0" y="0" width=${W} height=${H} fill="transparent" @pointerdown=${(
        e: PointerEvent,
      ) => {
        e.stopPropagation();
        state.selected = null;
        ctx.refresh();
      }} />
      ${doc.items.map((item, i) => {
        const r = state.drag?.id === item.id ? state.drag.rect : item.rect;
        const selected = state.selected === item.id;
        // The keyboard moves the sticker through the same transient drag as the
        // pointer and commits one update when the key is released.
        const commit = () => {
          const d = state.drag;
          if (!d?.keys || d.id !== item.id) return;
          state.drag = null;
          if (JSON.stringify(d.rect) !== JSON.stringify(item.rect)) {
            ctx.dispatch({ type: 'sticker.update', id: opId(), itemId: item.id, rect: d.rect });
          }
          ctx.refresh();
        };
        const keys = elementKeys(ctx.stage, {
          select: () => {
            if (state.selected === item.id) return;
            state.selected = item.id;
            ctx.refresh();
          },
          move: (dx, dy) => {
            if (state.drag && !state.drag.keys) return;
            const base = state.drag?.id === item.id ? state.drag.rect : item.rect;
            // Unclamped, like the pointer move: a sticker may hang over the edge.
            const rect = { ...base, x: base.x + dx, y: base.y + dy };
            state.drag = { id: item.id, rect, mode: 'move', start: [0, 0], keys: true };
            ctx.refresh();
          },
          commit,
          remove: (el) => {
            commit();
            // Focus moves on before the sticker goes, so Tab stays in the editor.
            const next = doc.items[i + 1] ?? doc.items[i - 1] ?? null;
            state.selected = next?.id ?? null;
            state.focusPending = next?.id ?? null;
            if (!next) focusEditor(el);
            ctx.dispatch({ type: 'sticker.remove', id: opId(), itemId: item.id });
          },
          escape: () => {
            const open = state.selected !== null || !!state.drag?.keys;
            if (state.drag?.keys) state.drag = null;
            state.selected = null;
            ctx.refresh();
            return open;
          },
        });
        const cx = (r.x + r.width / 2) * W;
        const cy = (r.y + r.height / 2) * H;
        const deg = (item.rotation * 180) / Math.PI;
        return svg`<g transform=${`rotate(${deg} ${cx} ${cy})`}>
          <rect data-interactive data-item=${item.id} tabindex="0" role="button" aria-pressed=${selected ? 'true' : 'false'} aria-label=${ctx.t('sticker.item', { n: i + 1 })} ${focusWhen(state, item.id)} @focus=${keys.focus} @blur=${keys.blur} @keydown=${keys.keydown} @keyup=${keys.keyup} x=${r.x * W} y=${r.y * H} width=${r.width * W} height=${r.height * H} fill="rgba(255,255,255,0.001)" stroke=${selected ? 'var(--sealpixel-color-accent)' : 'rgba(255,255,255,0.6)'} stroke-width=${sw} stroke-dasharray=${selected ? 'none' : `${4 / zoom} ${3 / zoom}`} style="cursor:move" @pointerdown=${begin(item, 'move')} />
          ${selected ? svg`<circle data-interactive data-handle="scale" cx=${(r.x + r.width) * W} cy=${(r.y + r.height) * H} r=${hr} fill="white" stroke="var(--sealpixel-color-accent)" stroke-width=${sw} style="cursor:nwse-resize" @pointerdown=${begin(item, 'scale')} />` : null}
        </g>`;
      })}
      ${
        selectedItem
          ? deleteHandle(
              toPx(state.drag?.id === selectedItem.id ? state.drag.rect : selectedItem.rect, W, H),
              ctx.stage,
              ctx.t('sticker.delete'),
              () => {
                state.selected = null;
                ctx.dispatch({ type: 'sticker.remove', id: opId(), itemId: selectedItem.id });
              },
            )
          : nothing
      }
    `;
  },
};
