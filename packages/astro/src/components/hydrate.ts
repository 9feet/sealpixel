/**
 * The client script of `SealpixelEditor.astro`. The component renders plain
 * data as `data-*` attributes; this script copies it into the properties that
 * the element reads.
 */

type EditorElement = HTMLElement & {
  src: unknown;
  locale: string;
  defaultEditLog: unknown;
};

function hydrateEditors(): void {
  for (const el of document.querySelectorAll<EditorElement>(
    'sealpixel-editor[data-src], sealpixel-editor[data-locale]',
  )) {
    // A second pass must not reset an editor, for example one that the router kept.
    if (el.hasAttribute('data-hydrated')) continue;
    el.setAttribute('data-hydrated', '1');
    el.locale = el.getAttribute('data-locale') ?? 'en';
    const editLog = el.getAttribute('data-edit-log');
    if (editLog) el.defaultEditLog = JSON.parse(editLog);
    const src = el.getAttribute('data-src');
    if (src) el.src = src;
  }
}

let started = false;

/**
 * Hydrates the editors on the page now and after every client-side navigation.
 * A module script runs once per full page load, but the ClientRouter swaps
 * pages without one and fires `astro:page-load` instead.
 */
export function startHydration(): void {
  hydrateEditors();
  if (started) return;
  started = true;
  document.addEventListener('astro:page-load', hydrateEditors);
}
