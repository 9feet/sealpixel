import { css } from 'lit';

/**
 * Design tokens. Every component reads these custom properties, so a host
 * page restyles the editor by setting them on `<sealpixel-editor>`.
 *
 * The default look: deep graphite surfaces with a coral accent, soft 12 px
 * radii, quiet borders and one elevated panel. Dark text on the accent keeps
 * AA contrast; muted text stays above 4.5:1 on every surface.
 *
 * Motion runs on three durations and three curves. `--sealpixel-ease` is the
 * standard curve for a state change the pointer already explains, such as hover
 * or press. `--sealpixel-ease-out` decelerates hard and suits something that
 * arrives: a panel, a toast, a view that settles after a fit.
 * `--sealpixel-ease-spring` overshoots a little and stays reserved for a control
 * the finger is on, where the overshoot reads as give and not as a bounce.
 */
export const tokens = css`
  :host {
    --sealpixel-color-bg: #0f1117;
    --sealpixel-color-surface: #161923;
    --sealpixel-color-surface-2: #1f2330;
    --sealpixel-color-surface-3: #2a2f3d;
    --sealpixel-color-border: #2b3040;
    --sealpixel-color-fg: #eef0f6;
    --sealpixel-color-fg-muted: #a3a9b8;
    --sealpixel-color-accent: #ff6f4c;
    --sealpixel-color-accent-fg: #1c0d08;
    --sealpixel-color-accent-soft: rgba(255, 111, 76, 0.16);
    --sealpixel-color-danger: #ef5a5a;
    --sealpixel-color-focus: #ff9b7e;
    --sealpixel-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
    --sealpixel-shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.3);
    --sealpixel-shadow-raised: 0 4px 12px rgba(0, 0, 0, 0.32);
    --sealpixel-radius: 12px;
    --sealpixel-radius-sm: 8px;
    --sealpixel-space: 8px;
    --sealpixel-font: 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    --sealpixel-font-size: 14px;
    --sealpixel-toolbar-size: 72px;
    --sealpixel-panel-size: 112px;
    --sealpixel-touch-target: 44px;
    /*
     * Height of a control in the bar. A mouse hits a 32 px target without
     * trying and nine of them stop reading as nine boxes; a finger does not,
     * so below it goes back to the full touch target. Both clear the 24 px
     * WCAG 2.2 minimum.
     */
    --sealpixel-control-height: 32px;
    --sealpixel-radius-pill: 999px;
    --sealpixel-stage-checker-a: #1a1d27;
    --sealpixel-stage-checker-b: #13161e;
    --sealpixel-duration-fast: 120ms;
    --sealpixel-duration: 200ms;
    --sealpixel-duration-slow: 320ms;
    --sealpixel-ease: cubic-bezier(0.3, 0, 0.2, 1);
    --sealpixel-ease-out: cubic-bezier(0.16, 1, 0.3, 1);
    --sealpixel-ease-spring: cubic-bezier(0.34, 1.4, 0.64, 1);
    /* The one-shot shorthand that hosts already override. */
    --sealpixel-transition: var(--sealpixel-duration-fast) var(--sealpixel-ease);
    color-scheme: dark;
  }
  :host([theme='light']) {
    --sealpixel-color-bg: #f4f2ee;
    --sealpixel-color-surface: #ffffff;
    --sealpixel-color-surface-2: #f1efea;
    --sealpixel-color-surface-3: #e6e3dc;
    --sealpixel-color-border: #e1ded6;
    --sealpixel-color-fg: #1a1a1f;
    --sealpixel-color-fg-muted: #5f6370;
    --sealpixel-color-accent: #c2410c;
    --sealpixel-color-accent-fg: #ffffff;
    --sealpixel-color-accent-soft: rgba(194, 65, 12, 0.08);
    --sealpixel-color-danger: #c73a3f;
    --sealpixel-color-focus: #c2410c;
    --sealpixel-shadow: 0 10px 30px rgba(30, 20, 10, 0.12);
    --sealpixel-shadow-sm: 0 1px 2px rgba(30, 20, 10, 0.08);
    --sealpixel-shadow-raised: 0 4px 12px rgba(30, 20, 10, 0.12);
    --sealpixel-stage-checker-a: #e9e6df;
    --sealpixel-stage-checker-b: #f4f2ee;
    color-scheme: light;
  }
  @media (pointer: coarse) {
    :host {
      --sealpixel-control-height: var(--sealpixel-touch-target);
    }
  }
  @media (prefers-color-scheme: light) {
    :host([theme='auto']) {
      --sealpixel-color-bg: #f4f2ee;
      --sealpixel-color-surface: #ffffff;
      --sealpixel-color-surface-2: #f1efea;
      --sealpixel-color-surface-3: #e6e3dc;
      --sealpixel-color-border: #e1ded6;
      --sealpixel-color-fg: #1a1a1f;
      --sealpixel-color-fg-muted: #5f6370;
      --sealpixel-color-accent: #c2410c;
      --sealpixel-color-accent-fg: #ffffff;
      --sealpixel-color-accent-soft: rgba(194, 65, 12, 0.08);
      --sealpixel-color-danger: #c73a3f;
      --sealpixel-color-focus: #c2410c;
      --sealpixel-shadow: 0 10px 30px rgba(30, 20, 10, 0.12);
      --sealpixel-shadow-sm: 0 1px 2px rgba(30, 20, 10, 0.08);
      --sealpixel-shadow-raised: 0 4px 12px rgba(30, 20, 10, 0.12);
      --sealpixel-stage-checker-a: #e9e6df;
      --sealpixel-stage-checker-b: #f4f2ee;
      color-scheme: light;
    }
  }
`;

/** Shared base styles for every component. */
export const base = css`
  *,
  *::before,
  *::after {
    box-sizing: border-box;
  }
  :host {
    font-family: var(--sealpixel-font);
    font-size: var(--sealpixel-font-size);
    color: var(--sealpixel-color-fg);
    -webkit-font-smoothing: antialiased;
  }
  :focus-visible {
    outline: 2px solid var(--sealpixel-color-focus);
    outline-offset: 2px;
  }
  /*
   * The author-level "important" here also beats the inline transforms the
   * stage writes, so a reduced-motion view jumps to its target and never
   * glides.
   */
  @media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
      transition: none !important;
      animation: none !important;
      scroll-behavior: auto !important;
    }
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
`;
