import type { ReactiveController, ReactiveControllerHost } from 'lit';
import type { UiTool } from '../tool.js';
import { isTextEntry } from './history-shortcuts-controller.js';

export interface ToolShortcutsOptions {
  /** False while there is no image to work on: every key is left alone. */
  ready: () => boolean;
  tools: () => readonly UiTool[];
  /** The id of the active tool. */
  active: () => string | null;
  /** Runs a shortcut of the active tool. */
  run: (action: NonNullable<UiTool['shortcuts']>[string]) => void;
  /** Makes a tool the active one. */
  activate: (id: string) => void;
}

/** The modifier and key state that names a key press. */
export type KeyPress = Pick<KeyboardEvent, 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>;

/**
 * The name of a key press as a tool writes it: `Mod+`, `Alt+` and `Shift+` in
 * that order, then the `code` of the key. `Mod` is Cmd or Ctrl. The Enter key
 * of the number pad is `Enter`.
 */
export function shortcutKey(e: KeyPress): string {
  const code = e.code === 'NumpadEnter' ? 'Enter' : e.code;
  return `${e.metaKey || e.ctrlKey ? 'Mod+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey ? 'Shift+' : ''}${code}`;
}

/**
 * What holds the focus when the key arrives.
 * - `text`: a text field of one line.
 * - `multiline`: a text area or editable content. Enter is a line break there.
 * - `select`: a menu. A letter moves its selection.
 * - `button`: a button, or an input that Enter or Space works, such as a checkbox.
 * - `other`: anything else in the editor.
 */
export type KeyTarget = 'text' | 'multiline' | 'select' | 'button' | 'other';

export type ToolKeyAction =
  | { kind: 'shortcut'; run: NonNullable<UiTool['shortcuts']>[string] }
  | { kind: 'activate'; id: string }
  /** The field keeps the key and commits its value. The focus goes back to the editor. */
  | { kind: 'release-field' };

/** The keys that work a button. */
const BUTTON_KEYS = new Set(['Enter', 'Space']);

/** True when no tool can act on the key, so the tools need not be resolved. */
export function keyStaysWithTarget(key: string, target: KeyTarget): boolean {
  if (target === 'multiline') return true;
  if (target === 'text' || target === 'select') return key !== 'Enter';
  return target === 'button' && BUTTON_KEYS.has(key);
}

/** Decides what a key press does. Null leaves the key to the element that has the focus. */
export function resolveToolKey(
  key: string,
  target: KeyTarget,
  tools: readonly UiTool[],
  active: string | null,
): ToolKeyAction | null {
  if (keyStaysWithTarget(key, target)) return null;
  const shortcut = tools.find((t) => t.id === active)?.shortcuts?.[key];
  if (target === 'text') return shortcut ? { kind: 'release-field' } : null;
  if (shortcut) return { kind: 'shortcut', run: shortcut };
  // The active tool is skipped, so a second tool with the same key stays in reach.
  const tool = tools.find((t) => t.hotkey === key && t.id !== active);
  return tool ? { kind: 'activate', id: tool.id } : null;
}

const BUTTONS = 'button, a[href], summary, [role="button"]';
/** Inputs that hold no text and that Enter or Space works. A range takes neither. */
const BUTTON_INPUTS = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'image',
  'radio',
  'reset',
  'submit',
]);

/**
 * Runs the shortcuts of the active tool and the keys that make a tool active,
 * while the focus is inside the host.
 *
 * A click with the pointer does not leave the focus on a button: the focus
 * goes back to the host. A focused button therefore means that the keyboard
 * put the focus on it, and the button keeps Enter and Space. After work with
 * the pointer, these keys reach the tool.
 */
export class ToolShortcutsController implements ReactiveController {
  /** True while a pointer is down in the host: a key does not cut a gesture off. */
  private pointerDown = false;

  constructor(
    private readonly host: ReactiveControllerHost & HTMLElement,
    private readonly options: ToolShortcutsOptions,
  ) {
    host.addController(this);
  }

  hostConnected(): void {
    this.host.addEventListener('keydown', this.onKeydown);
    this.host.addEventListener('click', this.onClick);
    // The capture phase: an overlay that stops the event does not hide it.
    this.host.addEventListener('pointerdown', this.onPointerDown, true);
    window.addEventListener('pointerup', this.onPointerEnd, true);
    window.addEventListener('pointercancel', this.onPointerEnd, true);
    // A release outside the window does not reach the page.
    window.addEventListener('blur', this.onPointerEnd);
  }

  hostDisconnected(): void {
    this.host.removeEventListener('keydown', this.onKeydown);
    this.host.removeEventListener('click', this.onClick);
    this.host.removeEventListener('pointerdown', this.onPointerDown, true);
    window.removeEventListener('pointerup', this.onPointerEnd, true);
    window.removeEventListener('pointercancel', this.onPointerEnd, true);
    window.removeEventListener('blur', this.onPointerEnd);
    this.pointerDown = false;
  }

  private onPointerDown = (e: PointerEvent) => {
    // Another mouse button opens a menu, and its release can stay away.
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.pointerDown = true;
  };

  private onPointerEnd = () => {
    this.pointerDown = false;
  };

  private onClick = (e: MouseEvent) => {
    // `detail` is 0 for a click that Enter or Space made on a focused button.
    if (e.detail === 0) return;
    const focused = deepActiveElement(this.host);
    if (isButton(focused) && e.composedPath().includes(focused)) {
      this.host.focus({ preventScroll: true });
    }
  };

  private onKeydown = (e: KeyboardEvent) => {
    // A held key repeats. A shortcut is one action, so only the first press counts.
    if (e.defaultPrevented || e.repeat || e.isComposing || this.pointerDown) return;
    if (!this.options.ready()) return;
    const target = e.composedPath()[0];
    const key = shortcutKey(e);
    const kind = targetKind(target);
    // Before the tools are resolved: most keys are typed text.
    if (keyStaysWithTarget(key, kind)) return;
    const action = resolveToolKey(key, kind, this.options.tools(), this.options.active());
    if (!action) return;
    if (action.kind === 'release-field') {
      // No preventDefault: the field commits its value on this key.
      this.host.focus({ preventScroll: true });
      return;
    }
    e.preventDefault();
    if (action.kind === 'shortcut') this.options.run(action.run);
    else this.options.activate(action.id);
    // The action can remove the focused element: a handle or a control of the
    // tool that was active. The focus then drops out of the editor, and the
    // next key would not arrive.
    void this.host.updateComplete.then(() => {
      if (this.host.isConnected && !this.host.matches(':focus-within')) {
        this.host.focus({ preventScroll: true });
      }
    });
  };
}

function targetKind(target: EventTarget | undefined): KeyTarget {
  if (target instanceof HTMLElement) {
    if (target.isContentEditable || target instanceof HTMLTextAreaElement) return 'multiline';
    if (target instanceof HTMLInputElement && BUTTON_INPUTS.has(target.type)) return 'button';
  }
  if (isTextEntry(target)) return 'text';
  if (target instanceof HTMLSelectElement) return 'select';
  return isButton(target) ? 'button' : 'other';
}

function isButton(target: EventTarget | null | undefined): target is HTMLElement {
  return target instanceof HTMLElement && target.matches(BUTTONS);
}

/** The focused element inside the host, through every shadow root. */
function deepActiveElement(host: HTMLElement): Element | null {
  let active: Element | null = host.shadowRoot?.activeElement ?? null;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}
