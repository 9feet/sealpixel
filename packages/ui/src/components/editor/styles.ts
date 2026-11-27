import { css } from 'lit';

/** The styles of `<sealpixel-editor>`: the shell grid, the settings bar, the toast and the empty state. */
export const editorStyles = css`
      :host {
        display: block;
        container-type: inline-size;
        background: var(--sealpixel-color-bg);
        color: var(--sealpixel-color-fg);
        height: 100%;
        min-height: 480px;
        min-width: 0;
        overflow: hidden;
      }
      :host(:focus) {
        outline: none;
      }
      .root {
        position: relative;
        display: grid;
        height: 100%;
        min-width: 0;
        grid-template:
          'nav' auto
          'stage' 1fr
          'panel' auto
          'toolbar' auto / 1fr;
        padding-bottom: env(safe-area-inset-bottom);
      }
      .root > * {
        min-width: 0;
        min-height: 0;
      }
      sealpixel-stage {
        grid-area: stage;
        min-height: 160px;
      }
      sealpixel-nav {
        grid-area: nav;
      }
      sealpixel-toolbar {
        grid-area: toolbar;
      }
      .panel {
        grid-area: panel;
        background: var(--sealpixel-color-surface);
        border-top: 1px solid var(--sealpixel-color-border);
        padding: var(--sealpixel-space) calc(var(--sealpixel-space) * 1.5);
        /*
         * The configured height, not a fitted one: a bar that grew and shrank
         * as the user moved between tools would resize the stage under them,
         * and the image would shift every time they changed their mind.
         *
         * The exception is a tool whose settings do not fit at all. Then the
         * bar takes the height they need, measured by syncPanelFit(), because
         * the alternative is worse: a fixed-height wrapping flex container has
         * no scrollable cross-axis overflow, so nothing scrolls and the sticky
         * choice row is pulled up over the settings. 34cqh caps both heights,
         * so a busy tool can never take the stage on a short viewport.
         */
        height: min(34cqh, max(var(--sealpixel-panel-size), var(--sealpixel-panel-fit, 0px)));
        overflow: auto;
        /*
         * A bottom bar lays its blocks across the width and wraps, where the
         * old right-hand column stacked them. Stacking five blocks in a bar
         * that is one or two rows tall would push the last of them out of
         * sight, so a block takes a full row only when it asks for one.
         */
        display: flex;
        flex-wrap: wrap;
        /*
         * Safe centring places the blocks in the middle while they fit and
         * at the start once they do not. Plain centring overflows a fixed bar
         * at both ends, and nothing scrolls back to what sits above the top.
         */
        align-items: center;
        align-content: safe center;
        justify-content: safe center;
        gap: var(--sealpixel-space) calc(var(--sealpixel-space) * 2);
        scrollbar-width: thin;
        scroll-behavior: smooth;
      }
      /*
       * A tool whose panel lays out to nothing gets no bar. Without this the
       * fixed height above reserves an empty surface and takes it off the
       * stage; see syncPanelFill(), which sets the attribute.
       */
      .panel[data-empty] {
        height: 0;
        padding: 0;
        border-top: 0;
        overflow: hidden;
      }
      /*
       * A dial needs room to be worth dragging, but it must not grow into all
       * of it: a dial that stretches pushes the controls beside it against the
       * two edges of the bar, and they stop reading as one group.
       */
      .panel > sealpixel-slider {
        flex: 0 1 360px;
        min-width: 240px;
      }
      /* Chips, presets and asset libraries always get their own full row. */
      .panel > .strip,
      .panel > .grid {
        flex: 1 1 100%;
      }
      .panel > .row,
      .panel > .rows,
      .panel > .field,
      .panel > .hint {
        flex: 0 1 auto;
      }
      /*
       * A tool panel has two kinds of control: the choice of what to work with
       * (a shape, a frame style, a preset, a parameter) and the settings for
       * whatever is chosen. The choice belongs at the bottom, next to the tool
       * rail it continues, and its settings appear above it. Side by side they
       * read as one undifferentiated row of buttons and it is not obvious which
       * of them changes what.
       *
       * Ordering here rather than in each tool keeps a panel's source in
       * reading order and lets a third-party tool join in with one class.
       */
      .panel > * {
        order: 1;
      }
      /*
       * Switching tools rebuilds the panel, so the rows rise on the new
       * children and never on a value change inside the open tool, where Lit
       * patches the same nodes.
       *
       * Transform only, deliberately. A fade would put the labels at partial
       * opacity for a moment, and a contrast audit that samples the panel
       * during that moment reports text it can read on screen as failing.
       * Transform also keeps the panel's own height still, which the layout
       * around it is measured against.
       */
      .panel > * {
        animation: sealpixel-panel-in var(--sealpixel-duration) var(--sealpixel-ease-out) both;
      }
      .panel > *:nth-child(2) {
        animation-delay: 25ms;
      }
      .panel > *:nth-child(n + 3) {
        animation-delay: 50ms;
      }
      @keyframes sealpixel-panel-in {
        from {
          transform: translateY(8px);
        }
      }
      /* Phones: option grids become one horizontal strip so the stage keeps its height. */
      .panel .grid,
      .panel .strip {
        display: flex;
        gap: var(--sealpixel-space);
        overflow-x: auto;
        scrollbar-width: none;
        padding-bottom: 2px;
        scroll-snap-type: x proximity;
      }
      .panel .grid::-webkit-scrollbar,
      .panel .strip::-webkit-scrollbar {
        display: none;
      }
      .panel .grid > *,
      .panel .strip > * {
        flex: 0 0 auto;
        min-width: 96px;
        scroll-snap-align: start;
      }
      .panel .strip > * {
        min-width: 0;
      }
      /*
       * The strip centres while it fits and scrolls from the first item once
       * it does not, so a short row of presets is not stranded at the left
       * edge of a wide bar.
       */
      .panel .strip {
        justify-content: safe center;
        align-items: end;
        scroll-behavior: smooth;
      }
      .panel .chips {
        gap: 2px;
      }
      /*
       * A segmented control: one pill holds the row, the segments share it. Six
       * separate buttons put six borders in a row and made the choice look like
       * six unrelated actions; one container says they are one decision with
       * one answer at a time.
       */
      .panel .group {
        display: inline-flex;
        gap: 2px;
        padding: 2px;
        background: var(--sealpixel-color-surface-2);
        border-radius: var(--sealpixel-radius-pill);
        flex: 0 0 auto;
      }
      .panel .group sealpixel-button::part(button) {
        background: transparent;
        border-color: transparent;
        min-height: calc(var(--sealpixel-control-height) - 4px);
        min-width: calc(var(--sealpixel-control-height) - 4px);
        padding: 0 calc(var(--sealpixel-space) * 1.25);
      }
      .panel .group sealpixel-button:hover::part(button) {
        background: color-mix(in srgb, var(--sealpixel-color-fg) 7%, transparent);
      }
      .panel .group sealpixel-button[pressed]::part(button) {
        background: var(--sealpixel-color-surface);
        color: var(--sealpixel-color-accent);
        box-shadow: var(--sealpixel-shadow-sm, none);
      }

      /* Filter tiles: the image is the control, the label only names it. */
      .panel .tiles {
        gap: calc(var(--sealpixel-space) * 0.75);
      }
      /*
       * The one control in the bar that gets bigger. Everywhere else the chrome
       * shrank; here the chrome is the point, because a preset is judged by
       * looking at it.
       */
      .panel .thumb {
        display: block;
        width: 100%;
        height: 64px;
        object-fit: cover;
        border-radius: var(--sealpixel-radius);
        background: var(--sealpixel-color-surface-2);
        box-shadow: 0 0 0 1px var(--sealpixel-color-border);
        transition:
          box-shadow var(--sealpixel-duration) var(--sealpixel-ease),
          transform var(--sealpixel-duration) var(--sealpixel-ease-spring);
      }
      .panel .tiles sealpixel-button {
        min-width: 84px;
        max-width: 84px;
      }
      .panel .tiles sealpixel-button::part(button) {
        flex-direction: column;
        gap: 6px;
        padding: 0;
        min-height: 0;
        height: auto;
        font-size: calc(var(--sealpixel-font-size) * 11 / 14);
        background: transparent;
        color: var(--sealpixel-color-fg-muted);
      }
      .panel .tiles sealpixel-button:hover .thumb {
        transform: translateY(-2px);
      }
      .panel .tiles sealpixel-button[pressed] .thumb {
        box-shadow:
          0 0 0 2px var(--sealpixel-color-surface),
          0 0 0 4px var(--sealpixel-color-accent);
      }
      .panel .tiles sealpixel-button[pressed]::part(button) {
        background: transparent;
        border-color: transparent;
        color: var(--sealpixel-color-fg);
      }
      /* Separates the untouched image from the presets. */
      .panel .divider {
        flex: 0 0 auto;
        align-self: stretch;
        width: 1px;
        min-width: 1px;
        margin: 6px calc(var(--sealpixel-space) * 0.5);
        background: var(--sealpixel-color-border);
        opacity: 0.55;
      }
      .panel .row.compact > sealpixel-button {
        flex: 0 0 auto;
        min-width: 72px;
      }
      /* Phones: sibling groups share one line and hints make room for the stage. */
      .panel .rows {
        display: flex;
        gap: var(--sealpixel-space);
        align-items: end;
      }
      /*
       * Content width, not an equal share. An equal share squeezed a text field
       * and a colour well down to a few pixels each and their labels ran into
       * one another; only a dial has a reason to take the leftover room.
       */
      .panel .rows > * {
        flex: 0 1 auto;
        min-width: 0;
      }
      /*
       * A dial needs travel to be worth dragging. Inside a settings row it was
       * sharing the width equally with a colour swatch and a checkbox and ended
       * up a few ticks wide, which is not a control any more. The row grows to
       * give it that width instead of shrinking to its contents.
       */
      /*
       * A settings row scrolls sideways when it is wider than the bar, the way
       * the choice row does. Letting it overflow instead left the last control
       * cut off at the edge with nothing to say it was there.
       */
      .panel > .rows {
        flex: 0 1 auto;
        max-width: 100%;
        overflow-x: auto;
        overflow-y: hidden;
        scrollbar-width: none;
        scroll-behavior: smooth;
        padding-bottom: 1px;
      }
      .panel > .rows::-webkit-scrollbar {
        display: none;
      }
      .panel > .rows > * {
        flex-shrink: 0;
      }
      .panel .rows > sealpixel-slider {
        flex: 0 1 260px;
        min-width: 220px;
      }
      .panel .rows .row {
        flex-wrap: nowrap;
      }
      .panel .rows .row > sealpixel-button {
        flex: 1 1 0;
        min-width: 0;
      }
      /*
       * A field fills its label, but never shrinks to nothing: a text box a
       * few pixels wide hides what was typed into it, and a select that narrow
       * hides which option is chosen.
       */
      .panel .rows select,
      .panel .rows input:not([type='checkbox']):not([type='color']) {
        width: 100%;
        min-width: 7em;
      }
      .panel .rows input[type='text'],
      .panel .rows textarea {
        min-width: 11em;
      }
      .panel .rows > .field:has(input[type='color']),
      .panel .rows > .field.check {
        flex: 0 0 auto;
      }
      /* A colour well is square, which makes the disc round. */
      .panel .rows > .field:has(input[type='color']) input {
        width: var(--sealpixel-control-height);
        aspect-ratio: 1;
      }
      .panel .swatches {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-bottom: 6px;
      }
      .panel .swatch {
        width: 24px;
        height: 24px;
        border-radius: 50%;
        border: 0;
        box-shadow: 0 0 0 1px var(--sealpixel-color-border);
        cursor: pointer;
        padding: 0;
        transition:
          transform var(--sealpixel-duration) var(--sealpixel-ease-spring),
          border-color var(--sealpixel-transition),
          box-shadow var(--sealpixel-duration) var(--sealpixel-ease);
      }
      .panel .swatch:hover {
        transform: scale(1.12);
      }
      .panel .swatch:active {
        transform: scale(0.94);
      }
      /* The ring sits off the disc, so the colour itself is never covered. */
      .panel .swatch[aria-pressed='true'] {
        box-shadow:
          0 0 0 2px var(--sealpixel-color-surface),
          0 0 0 3.5px var(--sealpixel-color-accent);
      }
      .panel:empty {
        display: none;
      }
      .toast {
        position: absolute;
        left: 50%;
        bottom: calc(var(--sealpixel-toolbar-size) + var(--sealpixel-space) * 2);
        /* Sits above the stage, never over the bar the user is working in. */
        transform: translateX(-50%);
        display: flex;
        align-items: center;
        gap: var(--sealpixel-space);
        max-width: calc(100% - var(--sealpixel-space) * 4);
        padding: calc(var(--sealpixel-space) * 1.25) calc(var(--sealpixel-space) * 2);
        border-radius: 999px;
        background: color-mix(in srgb, var(--sealpixel-color-surface) 92%, transparent);
        border: 1px solid var(--sealpixel-color-border);
        box-shadow: var(--sealpixel-shadow, 0 8px 24px rgba(0, 0, 0, 0.3));
        color: var(--sealpixel-color-fg);
        font-size: calc(var(--sealpixel-font-size) * 13 / 14);
        white-space: nowrap;
        backdrop-filter: blur(8px);
        cursor: pointer;
        z-index: 2;
        animation: sealpixel-toast-in var(--sealpixel-duration) var(--sealpixel-ease-out) both;
      }
      .toast:hover {
        border-color: var(--sealpixel-color-fg-muted);
      }
      .toast code {
        font: 12px ui-monospace, SFMono-Regular, Menlo, monospace;
        color: var(--sealpixel-color-fg-muted);
        padding: 2px 8px;
        border-radius: 999px;
        background: var(--sealpixel-color-surface-2);
      }
      @keyframes sealpixel-toast-in {
        from {
          opacity: 0;
          transform: translate(-50%, 12px) scale(0.96);
        }
      }
      /*
       * Wide layouts move the tool rail to the left edge and nothing else. The
       * panel stays a bottom bar at every width, so a control sits in the same
       * place on a phone and on a desktop, and the stage keeps the full width
       * it needs for a landscape image.
       */
      @container (min-width: 48rem) {
        /*
         * The rail runs the full height beside both the stage and the bar.
         * Stopping it above the bar cost it the bar's height, and with ten or
         * more tools the last of them ended up scrolled out of sight behind
         * the settings of the one already open.
         */
        .root {
          grid-template:
            'nav nav' auto
            'toolbar stage' 1fr
            'toolbar panel' auto / var(--sealpixel-toolbar-size) 1fr;
        }
        .panel {
          height: max(var(--sealpixel-panel-size), var(--sealpixel-panel-fit, 0px));
          padding: var(--sealpixel-space) calc(var(--sealpixel-space) * 2);
        }
        .panel[data-empty] {
          height: 0;
          padding: 0;
        }
        .toast {
          bottom: calc(var(--sealpixel-space) * 2);
        }
      }
      .panel .row {
        display: flex;
        gap: var(--sealpixel-space);
        flex-wrap: wrap;
      }
      .panel > .choice {
        order: 2;
        flex: 1 1 100%;
        justify-content: safe center;
        /*
         * Pinned to the foot of the bar. The choice is what gets the user out
         * of the tool they are in, so it has to stay reachable even when a
         * busy panel scrolls its settings.
         */
        position: sticky;
        bottom: 0;
        z-index: 1;
        background: var(--sealpixel-color-surface);
        padding-top: 4px;
        /*
         * One line that scrolls, never two that wrap. A wrapped second line
         * falls below the bar and takes whatever was on it out of reach, and
         * on a phone that was the reset button.
         */
        flex-wrap: nowrap;
        overflow-x: auto;
        overflow-y: hidden;
        scrollbar-width: none;
        scroll-behavior: smooth;
      }
      .panel > .choice::-webkit-scrollbar {
        display: none;
      }
      .panel > .choice > * {
        flex-shrink: 0;
      }
      .panel .field {
        display: grid;
        gap: 3px;
        justify-items: center;
        color: var(--sealpixel-color-fg-muted);
      }
      /* The label names the control; it is not the thing being read. */
      .panel .field > span,
      .panel .field > .lab {
        font-size: calc(var(--sealpixel-font-size) * 11 / 14);
        letter-spacing: 0.012em;
        line-height: 1.2;
      }
      .panel .hint {
        margin: 0;
        color: var(--sealpixel-color-fg-muted);
        font-size: calc(var(--sealpixel-font-size) * 12 / 14);
      }
      /*
       * Width and height are one measurement, so they sit against the link that
       * binds them rather than being two fields that happen to be adjacent.
       */
      .panel .dims {
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }
      .panel .dims input[type='number'] {
        width: 5.5em;
        min-width: 0;
        text-align: center;
        font-variant-numeric: tabular-nums;
        appearance: textfield;
      }
      .panel .dims input::-webkit-outer-spin-button,
      .panel .dims input::-webkit-inner-spin-button {
        appearance: none;
        margin: 0;
      }
      /* A value the link worked out, not one that was typed. */
      .panel .dims input.derived {
        color: var(--sealpixel-color-fg-muted);
        font-weight: 400;
      }
      .panel .dims sealpixel-button::part(button) {
        min-width: calc(var(--sealpixel-control-height) - 6px);
        min-height: calc(var(--sealpixel-control-height) - 6px);
        padding: 0;
        background: transparent;
        color: var(--sealpixel-color-fg-muted);
      }
      .panel .dims sealpixel-button[pressed]::part(button) {
        background: var(--sealpixel-color-accent-soft);
        color: var(--sealpixel-color-accent);
      }
      .panel .anchors {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 4px;
        max-width: 180px;
      }
      .panel .field.check {
        grid-template-columns: auto 1fr;
        align-items: center;
      }
      .panel textarea {
        font: inherit;
        color: var(--sealpixel-color-fg);
        background: var(--sealpixel-color-surface-2);
        border: 1px solid var(--sealpixel-color-border);
        border-radius: var(--sealpixel-radius-sm);
        padding: var(--sealpixel-space);
        resize: vertical;
      }
      /* A colour is a disc, not a box: it shows the colour and nothing else. */
      .panel input[type='color'] {
        /* Without this the engine keeps its own swatch metrics inside the box
           and the disc comes out an ellipse. */
        appearance: none;
        min-height: var(--sealpixel-control-height);
        height: var(--sealpixel-control-height);
        width: var(--sealpixel-control-height);
        padding: 0;
        border: 0;
        border-radius: 50%;
        background: transparent;
        cursor: pointer;
        overflow: hidden;
      }
      /* The swatch has to be told to fill the box; it does not by default. */
      .panel input[type='color']::-webkit-color-swatch-wrapper {
        padding: 0;
        width: 100%;
        height: 100%;
      }
      .panel input[type='color']::-webkit-color-swatch {
        width: 100%;
        height: 100%;
        border: 0;
        border-radius: 50%;
        box-shadow: 0 0 0 1px var(--sealpixel-color-border);
      }
      .panel input[type='color']::-moz-color-swatch {
        width: 100%;
        height: 100%;
        border: 0;
        border-radius: 50%;
        box-shadow: 0 0 0 1px var(--sealpixel-color-border);
      }
      .panel input:not([type='checkbox']):not([type='color']),
      .panel select {
        font: inherit;
        font-size: calc(var(--sealpixel-font-size) * 13 / 14);
        color: var(--sealpixel-color-fg);
        background: var(--sealpixel-color-surface-2);
        border: 1px solid transparent;
        border-radius: var(--sealpixel-radius-pill);
        min-height: var(--sealpixel-control-height);
        padding: 0 calc(var(--sealpixel-space) * 1.5);
      }
      /*
       * The chevron is drawn rather than left to the platform, so a select sits
       * next to a pill button instead of looking like a form field that walked
       * in from another page. The right padding keeps the text off it.
       */
      .panel select {
        appearance: none;
        padding-right: calc(var(--sealpixel-space) * 3);
        background-image:
          linear-gradient(45deg, transparent 50%, currentColor 50%),
          linear-gradient(135deg, currentColor 50%, transparent 50%);
        background-size: 5px 5px, 5px 5px;
        background-position:
          right 14px top 52%,
          right 10px top 52%;
        background-repeat: no-repeat;
        color: var(--sealpixel-color-fg);
      }
      .empty {
        grid-area: stage;
        display: grid;
        place-content: center;
        gap: var(--sealpixel-space);
        text-align: center;
        color: var(--sealpixel-color-fg-muted);
        padding: var(--sealpixel-space);
      }
      .empty {
        transition:
          background var(--sealpixel-duration) var(--sealpixel-ease),
          color var(--sealpixel-duration) var(--sealpixel-ease);
      }
      .empty.dragover {
        outline: 2px dashed var(--sealpixel-color-accent);
        outline-offset: -8px;
        background: var(--sealpixel-color-accent-soft, transparent);
        color: var(--sealpixel-color-fg);
      }
      /*
       * A source is loading: the mark, its core breathing. The outer square
       * stands still and the inner one swells and fades, in the muted
       * foreground so nothing reads as a warning. It stops under
       * prefers-reduced-motion and still reads as the mark.
       */
      .empty.loading {
        justify-items: center;
        gap: calc(var(--sealpixel-space) * 2);
      }
      .empty.loading p {
        margin: 0;
      }
      .mark {
        display: block;
        width: 40px;
        height: 40px;
        color: var(--sealpixel-color-fg-muted);
      }
      .mark .core {
        transform-origin: 16px 16px;
        animation: sealpixel-loading-breathe 1.8s var(--sealpixel-ease) infinite;
      }
      @keyframes sealpixel-loading-breathe {
        50% {
          opacity: 0.45;
          transform: scale(0.62);
        }
      }
      .error {
        grid-area: nav;
        align-self: end;
        justify-self: center;
        margin-top: calc(var(--sealpixel-toolbar-size) + 4px);
        z-index: 1;
        padding: 6px 10px;
        border-radius: var(--sealpixel-radius);
        background: var(--sealpixel-color-danger);
        color: white;
        font-size: calc(var(--sealpixel-font-size) * 12 / 14);
        box-shadow: var(--sealpixel-shadow-raised, none);
        animation: sealpixel-panel-in var(--sealpixel-duration) var(--sealpixel-ease-out) both;
      }
    `;
