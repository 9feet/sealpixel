import { html } from 'lit';

/**
 * A tool is plain data with template functions. This example uses Lit
 * templates because `@sealpixel/ui` renders them; returning DOM nodes works too.
 */
export const invertTool = {
  id: 'acme.invert',
  icon: '◑',
  label: 'Invert',
  panel: (ctx: {
    document: Record<string, unknown>;
    dispatch: (op: { type: string; id: string; [k: string]: unknown }) => void;
    hint: (h: { filter?: string } | null) => void;
  }) => {
    const doc = ctx.document['acme.invert'] as { strength: number };
    return html`<sealpixel-slider
      data-param="strength"
      .label=${'Strength'}
      .value=${doc.strength}
      .min=${0}
      .max=${1}
      .step=${0.01}
      @slide=${(e: CustomEvent<number>) => ctx.hint({ filter: `invert(${e.detail})` })}
      @commit=${(e: CustomEvent<number>) => {
        ctx.hint(null);
        ctx.dispatch({
          type: 'acme.invert.set',
          id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
          strength: e.detail,
        });
      }}
    ></sealpixel-slider>`;
  },
};
