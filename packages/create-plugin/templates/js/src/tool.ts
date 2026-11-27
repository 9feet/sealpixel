import { html } from 'lit';

/** Panel rendered by `@sealpixel/ui`. `ctx.hint` drives the cheap live preview while dragging. */
export const tool = {
  id: '__PLUGIN_ID__',
  icon: '✦',
  label: '__PLUGIN_NAME__',
  panel: (ctx: {
    document: Record<string, unknown>;
    dispatch: (op: { type: string; id: string; [k: string]: unknown }) => void;
    hint: (h: { filter?: string } | null) => void;
  }) => {
    const doc = ctx.document['__PLUGIN_ID__'] as { amount: number };
    return html`<sealpixel-slider
      .label=${'Amount'}
      .value=${doc.amount}
      .min=${0}
      .max=${1}
      .step=${0.01}
      @slide=${(e: CustomEvent<number>) => ctx.hint({ filter: `brightness(${1 - e.detail})` })}
      @commit=${(e: CustomEvent<number>) => {
        ctx.hint(null);
        ctx.dispatch({
          type: '__PLUGIN_ID__.set',
          id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
          amount: e.detail,
        });
      }}
    ></sealpixel-slider>`;
  },
};
