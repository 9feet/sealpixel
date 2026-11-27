/**
 * What makes a settings bar worth its height: a control, or anything that
 * draws. Plain `div`s are the tools' own scaffolding and never count.
 */
const PANEL_CONTENT = 'select, input, textarea, button, img, svg, canvas, a, [role]';

/**
 * Collapses the settings bar when the open tool has nothing to put in it.
 *
 * A tool renders its own structure, and a structure can hold nothing: crop
 * with `rotation`, `flip` and `reset` off and a single enforced aspect emits
 * two empty wrappers. The bar is a fixed height on purpose — see `.panel` —
 * so that reserved an empty bordered surface and took the same height off
 * the stage. On the landing page's avatar card that was 240 px of nothing
 * against a 178 px stage, and the photo rendered at 10 percent.
 *
 * Read from the DOM rather than asked of the tool: every tool would
 * otherwise have to declare it, and a tool whose panel empties out only
 * under some options would get it wrong.
 *
 * Not measured by size either. The empty wrappers still lay out — the row
 * is 8px from its own gap and the group 4px from its border — so a
 * bounding box tells content and scaffolding apart not at all. What counts
 * is a control or a word: a custom element, a form control, or any text.
 */
export function syncPanelFill(panel: HTMLElement): void {
  const filled =
    (panel.textContent ?? '').trim().length > 0 ||
    Array.from(panel.querySelectorAll('*')).some(
      (node) => node.tagName.includes('-') || node.matches(PANEL_CONTENT),
    );
  panel.toggleAttribute('data-empty', !filled);
  syncPanelFit(panel, filled);
}

/**
 * Lets the settings bar grow to the height its content needs.
 *
 * The bar is a fixed height so that moving between tools does not resize
 * the stage under the user. When a tool needs more than that height, the
 * overflow has nowhere to go: a wrapping flex container of fixed height has
 * no scrollable cross-axis overflow, so `overflow: auto` never produces a
 * scrollbar, and the sticky choice row — which pins itself inside the
 * scrollport — is dragged up over the settings instead. The colour swatch
 * ends up half covered and the fill toggle disappears behind the shapes.
 *
 * WebKit is where this surfaced, on a real iPhone: it lays these controls
 * taller than Blink does, and at phone width crop, finetune and annotate
 * needed 138, 140 and 136 pixels against the 112 the bar had. Raising the
 * default would have taken those pixels off every stage in every engine, so
 * the height is measured instead and only the bar that needs more gets it.
 * `34cqh` still caps it, so a busy tool cannot eat the stage.
 */
function syncPanelFit(panel: HTMLElement, filled: boolean): void {
  panel.style.removeProperty('--sealpixel-panel-fit');
  if (!filled) return;
  // Read after the reset, so a bar that has since shrunk measures its own
  // content and not the height it was given last time.
  const needed = panel.scrollHeight;
  if (needed > panel.clientHeight) {
    panel.style.setProperty('--sealpixel-panel-fit', `${needed}px`);
  }
}
