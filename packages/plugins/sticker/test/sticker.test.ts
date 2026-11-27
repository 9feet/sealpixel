import {
  compile,
  createEditLog,
  createHistory,
  createRegistry,
  dispatch,
  toPipeline,
} from '@sealpixel/core';
import { describe, expect, it } from 'vitest';
import { stickerAdd, stickerPlugin } from '../src/index.js';

const registry = createRegistry([stickerPlugin]);
const source = { id: 's', width: 100, height: 50 };
const ctx = { logical: source, actual: source, scale: 1, mode: 'truth' as const };
const rect = { x: 0.1, y: 0.1, width: 0.3, height: 0.3 };

describe('sticker plugin', () => {
  it('validates and applies defaults', () => {
    expect(stickerAdd.schema.parse({ type: 'sticker.add', id: '1', asset: 'a', rect }).asset).toBe(
      'a',
    );
    expect(() =>
      stickerAdd.schema.parse({ type: 'sticker.add', id: '1', asset: '', rect }),
    ).toThrow();
    expect(() =>
      stickerAdd.schema.parse({ type: 'sticker.add', id: '1', asset: 'a', rect, opacity: 2 }),
    ).toThrow();
    let h = createHistory(createEditLog(source, registry));
    h = dispatch(h, { type: 'sticker.add', id: 'a', asset: 'logo', rect });
    h = dispatch(h, { type: 'sticker.update', id: 'b', itemId: 'a', rotation: 0.5, opacity: 0.5 });
    expect(toPipeline(compile(h.log, registry), registry, ctx)).toEqual([
      {
        kind: 'core',
        name: 'sticker',
        order: 500,
        params: {
          items: [{ asset: 'logo', rect, rotation: 0.5, opacity: 0.5, flipX: false, flipY: false }],
        },
      },
    ]);
    h = dispatch(h, { type: 'sticker.remove', id: 'c', itemId: 'a' });
    expect(toPipeline(compile(h.log, registry), registry, ctx)).toEqual([]);
  });
});
