import type { EditorSession } from '@sealpixel/core';
import type { ReactiveController, ReactiveControllerHost } from 'lit';

export interface HistoryShortcutsOptions {
  /** The live session, or null before there is one. */
  session: () => EditorSession | null;
  /** `none` turns the shortcuts off. */
  showHistory: () => 'all' | 'buttons' | 'none';
}

/** Cmd/Ctrl+Z undoes, Shift+Cmd/Ctrl+Z and Cmd/Ctrl+Y redo, while focus is inside the host. */
export class HistoryShortcutsController implements ReactiveController {
  constructor(
    private readonly host: ReactiveControllerHost & HTMLElement,
    private readonly options: HistoryShortcutsOptions,
  ) {
    host.addController(this);
  }

  hostConnected(): void {
    const host = this.host;
    // Keyboard shortcuts need focus inside the editor. WebKit does not focus
    // buttons on click, so pull focus in on any pointer interaction. The
    // capture phase: an overlay that stops the event does not hide it.
    if (!host.hasAttribute('tabindex')) host.tabIndex = -1;
    host.addEventListener('keydown', this.onKeydown);
    host.addEventListener('pointerdown', this.onPointerDown, true);
  }

  hostDisconnected(): void {
    this.host.removeEventListener('keydown', this.onKeydown);
    this.host.removeEventListener('pointerdown', this.onPointerDown, true);
  }

  private onPointerDown = () => {
    if (!this.host.matches(':focus-within')) this.host.focus({ preventScroll: true });
  };

  private onKeydown = (e: KeyboardEvent) => {
    const session = this.options.session();
    if (!session || session.getState().status !== 'ready') return;
    // Undo inside a text field belongs to the field: it takes back the typing,
    // not the last edit of the image.
    if (isTextEntry(e.composedPath()[0])) return;
    const mod = e.metaKey || e.ctrlKey;
    if (this.options.showHistory() === 'none') return;
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) session.redo();
      else session.undo();
    } else if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      session.redo();
    }
  };
}

/** Input types that hold no text, so Cmd/Ctrl+Z on them has nothing of their own to undo. */
const NON_TEXT_INPUTS = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

/** True for an element that takes typed text: a text field, a text area or editable content. */
export function isTextEntry(target: EventTarget | undefined): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLInputElement && !NON_TEXT_INPUTS.has(target.type);
}
