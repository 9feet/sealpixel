import { html } from 'lit';
import { describe, expect, it, vi } from 'vitest';
import {
  keyStaysWithTarget,
  resolveToolKey,
  shortcutKey,
} from '../src/controllers/tool-shortcuts-controller.js';
import type { UiTool } from '../src/tool.js';

const press = (
  code: string,
  mods: Partial<Record<'meta' | 'ctrl' | 'alt' | 'shift', boolean>> = {},
) =>
  shortcutKey({
    code,
    metaKey: mods.meta ?? false,
    ctrlKey: mods.ctrl ?? false,
    altKey: mods.alt ?? false,
    shiftKey: mods.shift ?? false,
  });

describe('shortcutKey', () => {
  it('is the code of the key when no modifier is down', () => {
    expect(press('KeyC')).toBe('KeyC');
    expect(press('Enter')).toBe('Enter');
  });

  it('puts the modifiers in front in a fixed order', () => {
    expect(press('KeyX', { shift: true })).toBe('Shift+KeyX');
    expect(press('KeyL', { shift: true, alt: true, meta: true })).toBe('Mod+Alt+Shift+KeyL');
  });

  it('names Cmd and Ctrl the same', () => {
    expect(press('KeyL', { ctrl: true })).toBe(press('KeyL', { meta: true }));
  });

  it('names the Enter key of the number pad Enter', () => {
    expect(press('NumpadEnter')).toBe('Enter');
  });
});

describe('resolveToolKey', () => {
  const leave = vi.fn();
  const swap = vi.fn();
  const tool = (id: string, rest: Partial<UiTool> = {}): UiTool => ({
    id,
    icon: '',
    label: id,
    panel: () => html``,
    ...rest,
  });
  const tools = [
    tool('crop', { hotkey: 'KeyC', shortcuts: { Enter: leave, 'Shift+KeyX': swap, Space: swap } }),
    tool('finetune'),
    tool('filter', { hotkey: 'KeyF' }),
  ];

  it('runs a shortcut of the active tool', () => {
    expect(resolveToolKey('Enter', 'other', tools, 'crop')).toEqual({
      kind: 'shortcut',
      run: leave,
    });
    expect(resolveToolKey('Shift+KeyX', 'other', tools, 'crop')).toEqual({
      kind: 'shortcut',
      run: swap,
    });
  });

  it('does not run a shortcut of a tool that is not active', () => {
    expect(resolveToolKey('Enter', 'other', tools, 'finetune')).toBeNull();
  });

  it('makes the tool of a hotkey active', () => {
    expect(resolveToolKey('KeyC', 'other', tools, 'finetune')).toEqual({
      kind: 'activate',
      id: 'crop',
    });
  });

  it('does nothing for the hotkey of the active tool', () => {
    expect(resolveToolKey('KeyC', 'other', tools, 'crop')).toBeNull();
  });

  it('does not take a hotkey with a modifier', () => {
    expect(resolveToolKey(press('KeyC', { meta: true }), 'other', tools, 'finetune')).toBeNull();
    expect(resolveToolKey(press('KeyC', { shift: true }), 'other', tools, 'finetune')).toBeNull();
  });

  it('leaves every key in a text field to the field, and only releases it on Enter', () => {
    expect(resolveToolKey('KeyC', 'text', tools, 'finetune')).toBeNull();
    expect(resolveToolKey('Shift+KeyX', 'text', tools, 'crop')).toBeNull();
    expect(resolveToolKey('Enter', 'text', tools, 'crop')).toEqual({ kind: 'release-field' });
    expect(resolveToolKey('Enter', 'text', tools, 'finetune')).toBeNull();
  });

  it('leaves Enter and Space to a focused button', () => {
    expect(resolveToolKey('Enter', 'button', tools, 'crop')).toBeNull();
    expect(resolveToolKey('Space', 'button', tools, 'crop')).toBeNull();
    expect(resolveToolKey('Shift+KeyX', 'button', tools, 'crop')).toEqual({
      kind: 'shortcut',
      run: swap,
    });
    expect(resolveToolKey('KeyF', 'button', tools, 'crop')).toEqual({
      kind: 'activate',
      id: 'filter',
    });
  });

  it('takes only Enter from a menu', () => {
    expect(resolveToolKey('Enter', 'select', tools, 'crop')).toEqual({
      kind: 'shortcut',
      run: leave,
    });
    expect(resolveToolKey('KeyF', 'select', tools, 'crop')).toBeNull();
    expect(resolveToolKey('Shift+KeyX', 'select', tools, 'crop')).toBeNull();
  });

  it('leaves every key in a text area to the text area', () => {
    expect(resolveToolKey('Enter', 'multiline', tools, 'crop')).toBeNull();
    expect(resolveToolKey('KeyF', 'multiline', tools, 'crop')).toBeNull();
  });

  it('reaches a second tool with the same hotkey from the first', () => {
    const twice = [...tools, tool('custom', { hotkey: 'KeyC' })];
    expect(resolveToolKey('KeyC', 'other', twice, 'finetune')).toEqual({
      kind: 'activate',
      id: 'crop',
    });
    expect(resolveToolKey('KeyC', 'other', twice, 'crop')).toEqual({
      kind: 'activate',
      id: 'custom',
    });
  });
});

describe('keyStaysWithTarget', () => {
  it('is true for typed text, so the tools are not resolved for it', () => {
    expect(keyStaysWithTarget('KeyC', 'text')).toBe(true);
    expect(keyStaysWithTarget('Enter', 'multiline')).toBe(true);
    expect(keyStaysWithTarget('KeyF', 'select')).toBe(true);
    expect(keyStaysWithTarget('Space', 'button')).toBe(true);
  });

  it('is false for a key that a tool can act on', () => {
    expect(keyStaysWithTarget('Enter', 'text')).toBe(false);
    expect(keyStaysWithTarget('Enter', 'select')).toBe(false);
    expect(keyStaysWithTarget('KeyC', 'button')).toBe(false);
    expect(keyStaysWithTarget('Enter', 'other')).toBe(false);
  });
});
