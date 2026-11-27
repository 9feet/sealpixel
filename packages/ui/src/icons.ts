import { html, svg, type TemplateResult } from 'lit';

const wrap = (body: TemplateResult) => html`<svg
  viewBox="0 0 24 24"
  width="1em"
  height="1em"
  fill="none"
  stroke="currentColor"
  stroke-width="1.5"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
>
  ${body}
</svg>`;

/**
 * Stroke icons on a 24 px grid. They size with `font-size` and colour with
 * `currentColor`, so a theme restyles them without overriding markup.
 * Hosts replace them per tool through `tool.icon` or per button via slots.
 */
/** Trash can on the 24 px grid; tools draw it inside SVG overlays. */
export const TRASH_PATH =
  'M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6';

export const icons = {
  assist: wrap(
    svg`<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" /><path d="M12 8v2M12 14v2M8 12h2M14 12h2" /><path d="M12 11l.6 1.4L14 13l-1.4.6L12 15l-.6-1.4L10 13l1.4-.6z" fill="currentColor" stroke="none" />`,
  ),
  crop: wrap(svg`<path d="M6 2v14a2 2 0 0 0 2 2h14" /><path d="M18 22V8a2 2 0 0 0-2-2H2" />`),
  finetune: wrap(
    svg`<path d="M4 6h10M18 6h2M4 12h2M10 12h10M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="8" cy="12" r="2" /><circle cx="18" cy="18" r="2" />`,
  ),
  filter: wrap(
    svg`<circle cx="9" cy="10" r="5.5" /><circle cx="15" cy="10" r="5.5" /><circle cx="12" cy="15" r="5.5" />`,
  ),
  redact: wrap(
    svg`<path d="M3 5.5h18M3 18.5h11" /><rect x="4" y="9" width="12" height="6" rx="1.5" fill="currentColor" stroke="none" /><path d="M19 12h2" />`,
  ),
  annotate: wrap(
    svg`<path d="M4 20l4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20z" /><path d="M13.5 7.5l3 3" />`,
  ),
  sticker: wrap(
    svg`<path d="M14.5 3H6a2.5 2.5 0 0 0-2.5 2.5v13A2.5 2.5 0 0 0 6 21h5.2L21 11.2V5.5A2.5 2.5 0 0 0 18.5 3z" /><path d="M11.2 21v-7.3a2.5 2.5 0 0 1 2.5-2.5H21" />`,
  ),
  frame: wrap(
    svg`<rect x="2.5" y="2.5" width="19" height="19" rx="2" /><path d="M7 2.5v19M17 2.5v19M2.5 7h19M2.5 17h19" opacity="0.5" />`,
  ),
  watermark: wrap(
    svg`<rect x="2.5" y="4.5" width="19" height="15" rx="2" /><circle cx="16.5" cy="15" r="3.4" /><path d="M17.9 13.6a2 2 0 1 0 0 2.8" />`,
  ),
  resize: wrap(svg`<path d="M21 3h-6M21 3v6M21 3l-7 7" /><path d="M3 21h6M3 21v-6M3 21l7-7" />`),
  link: wrap(
    svg`<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />`,
  ),
  linkOff: wrap(
    svg`<path d="M9 17l-1.2 1.2a5 5 0 0 1-7-7L2 10" /><path d="M15 7l1.2-1.2a5 5 0 0 1 7 7L22 14" /><path d="M3 3l18 18" />`,
  ),
  alignLeft: wrap(svg`<path d="M4 6h16M4 12h10M4 18h14" />`),
  alignCenter: wrap(svg`<path d="M4 6h16M7 12h10M5 18h14" />`),
  alignRight: wrap(svg`<path d="M4 6h16M10 12h10M6 18h14" />`),
  trash: wrap(svg`<path d=${TRASH_PATH} />`),
  undo: wrap(svg`<path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" />`),
  redo: wrap(svg`<path d="m15 14 5-5-5-5" /><path d="M20 9H10a6 6 0 0 0 0 12h3" />`),
  download: wrap(svg`<path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M4 21h16" />`),
  export: wrap(
    svg`<path d="M12 3v12" /><path d="m7 8 5-5 5 5" /><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />`,
  ),
  image: wrap(
    svg`<rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.75" /><path d="m21 16-5-5-9 9" />`,
  ),
} as const;

export type IconName = keyof typeof icons;
