import { createRegistry } from '@sealpixel/core';
import {
  cropPlugin,
  defaultPlugins,
  REDACT_DEFAULT_OPTIONS,
  stickerPlugin,
  watermarkPlugin,
} from '@sealpixel/plugins';
import { describe, expect, it } from 'vitest';
import { createI18n } from '../src/i18n.js';
import { applyDrag, centredSquare } from '../src/tools/crop.js';
import { finetuneCss } from '../src/tools/finetune.js';
import { toolsFor } from '../src/tools/index.js';
import { newRegionFeather, newRegionMode, translateRegion } from '../src/tools/redact.js';

const full = { x: 0, y: 0, width: 1, height: 1 };

describe('crop gizmo math', () => {
  it('resets a circle crop to the largest centred square, as the initial op writes it', () => {
    const circle = createRegistry([cropPlugin.configure({ shape: 'circle' })]);
    for (const [width, height] of [
      [120, 80],
      [30, 120],
      [64, 64],
    ] as const) {
      const r = centredSquare({ width, height });
      expect(r.width * width).toBeCloseTo(Math.min(width, height), 9);
      expect(r.height * height).toBeCloseTo(Math.min(width, height), 9);
      expect(r.x + r.width / 2).toBeCloseTo(0.5, 9);
      expect(r.y + r.height / 2).toBeCloseTo(0.5, 9);
      const [initial] = circle.initialOps({ id: 's', width, height });
      expect((initial as { rect?: unknown }).rect).toEqual(r);
    }
  });

  it('moves within bounds', () => {
    const r = applyDrag({ x: 0.1, y: 0.1, width: 0.5, height: 0.5 }, 'move', 0.7, -0.5, null, 1.5);
    expect(r).toEqual({ x: 0.5, y: 0, width: 0.5, height: 0.5 });
  });

  it('resizes from a corner and never collapses below the minimum', () => {
    expect(applyDrag(full, 'se', -0.5, -0.25, null, 1.5)).toEqual({
      x: 0,
      y: 0,
      width: 0.5,
      height: 0.75,
    });
    const tiny = applyDrag(full, 'se', -2, -2, null, 1.5);
    expect(tiny.width).toBeCloseTo(0.02);
    expect(tiny.height).toBeCloseTo(0.02);
  });

  it('keeps the aspect ratio when locked', () => {
    // Stage 300x200 (aspect 1.5), lock output to square: width_n / height_n = 1 / 1.5.
    const r = applyDrag(full, 'se', -0.4, 0, 1, 1.5);
    expect(r.width / r.height).toBeCloseTo(1 / 1.5);
    expect(r.x + r.width).toBeLessThanOrEqual(1);
    expect(r.y + r.height).toBeLessThanOrEqual(1);
    const nw = applyDrag({ x: 0.2, y: 0.2, width: 0.6, height: 0.6 }, 'nw', 0.1, 0, 1, 1.5);
    expect(nw.x + nw.width).toBeCloseTo(0.8);
  });
});

describe('finetune tier-A css', () => {
  it('maps parameters to CSS filters and is empty at identity', () => {
    const identity = {
      brightness: 0,
      contrast: 0,
      saturation: 0,
      exposure: 0,
      gamma: 1,
      clarity: 0,
      vignette: 0,
    };
    expect(finetuneCss(identity)).toBe('');
    expect(finetuneCss({ ...identity, brightness: 0.5, exposure: 1 })).toBe(
      'brightness(2) brightness(1.25)',
    );
    expect(finetuneCss({ ...identity, saturation: -1 })).toBe('saturate(0)');
  });
});

describe('i18n', () => {
  it('interpolates and falls back to English', () => {
    const t = createI18n('de', { 'nav.undo': 'Rückgängig' }).t;
    expect(t('nav.undo')).toBe('Rückgängig');
    expect(t('status.exported', { width: 10, height: 20 })).toBe('Exported 10 by 20 pixels');
    expect(t('missing.key')).toBe('missing.key');
  });
});

describe('tool registry', () => {
  it('orders built-in tools and skips plugins without a tool', () => {
    expect(toolsFor(defaultPlugins).map((t) => t.id)).toEqual([
      'crop',
      'finetune',
      'filter',
      'redact',
      'annotate',
      'frame',
      'resize',
    ]);
    // Sticker and watermark are out of the default set but keep their tools,
    // so adding the plugin is all it takes to get the UI back, in stage order.
    expect(toolsFor([...defaultPlugins, stickerPlugin, watermarkPlugin]).map((t) => t.id)).toEqual([
      'crop',
      'finetune',
      'filter',
      'redact',
      'annotate',
      'sticker',
      'frame',
      'watermark',
      'resize',
    ]);
    expect(
      toolsFor([
        {
          id: 'x',
          version: 1,
          operations: [],
          initialDocument: {},
          stage: { name: 'x', order: 1 },
          toPlan: () => null,
          kernel: { kind: 'core' },
        },
      ]),
    ).toEqual([]);
  });
});

describe('redact mode of a new region', () => {
  it('is mosaic with the default options', () => {
    expect(newRegionMode(REDACT_DEFAULT_OPTIONS, null)).toBe('mosaic');
  });

  it('follows defaultMode when the options set one', () => {
    expect(newRegionMode({ ...REDACT_DEFAULT_OPTIONS, defaultMode: 'pixelate' }, null)).toBe(
      'pixelate',
    );
  });
});

describe('redact soft edge for a new region', () => {
  const options = { ...REDACT_DEFAULT_OPTIONS, featherRange: { min: 0, max: 24, step: 2 } };

  it('takes defaultFeather until the user picks', () => {
    expect(newRegionFeather({ ...options, defaultFeather: 4 }, null)).toBe(4);
  });

  it('takes the pick on a step of the range, and never past its end', () => {
    expect(newRegionFeather(options, 5)).toBe(6);
    expect(newRegionFeather(options, 100)).toBe(24);
  });

  it('ignores the pick when the control is hidden', () => {
    expect(newRegionFeather({ ...options, feather: false, defaultFeather: 2 }, 10)).toBe(2);
  });
});

describe('redact keyboard move', () => {
  it('stops a rectangle at the image edge', () => {
    const rect = { kind: 'rect' as const, rect: { x: 0.8, y: 0.1, width: 0.15, height: 0.2 } };
    expect(translateRegion(rect, 0.1, -0.2, 200, 100)).toEqual({
      kind: 'rect',
      rect: { x: 0.85, y: 0, width: 0.15, height: 0.2 },
    });
  });

  it('stops a turned rect or ellipse where a turned corner reaches the edge', () => {
    // 40 by 20 px about (100, 50) on a 200 by 100 stage, turned by a quarter: on
    // screen it is 20 px wide and 40 px tall, so it can move down by 30 px only.
    const box = { x: 0.4, y: 0.4, width: 0.2, height: 0.2 };
    for (const kind of ['rect', 'ellipse'] as const) {
      const moved = translateRegion({ kind, rect: box, rotation: Math.PI / 2 }, 0, 0.5, 200, 100);
      expect(moved).toEqual({
        kind,
        rect: { ...box, x: expect.closeTo(0.4, 9), y: expect.closeTo(0.7, 9) },
        rotation: Math.PI / 2,
      });
    }
  });

  it('stops a long turned rect where its unturned rect reaches the edge', () => {
    // 70 by 40 px on a 100 by 400 stage, turned by 85 degrees: its turned corners
    // are 17 px from the left edge, but its unturned rect starts at 5 px.
    const rect = { x: 0.05, y: 0.45, width: 0.7, height: 0.1 };
    const moved = translateRegion(
      { kind: 'rect', rect, rotation: (85 * Math.PI) / 180 },
      -0.3,
      0,
      100,
      400,
    ) as { rect: typeof rect };
    expect(moved.rect.x).toBeCloseTo(0, 9);
    expect(moved.rect.y).toBe(0.45);
  });

  it('moves a path as one body and stops it at the edge', () => {
    const path = {
      kind: 'path' as const,
      points: [
        [0.1, 0.1],
        [0.3, 0.1],
        [0.2, 0.4],
      ] as [number, number][],
    };
    expect(translateRegion(path, 0.05, 0, 200, 100)).toEqual({
      kind: 'path',
      points: [
        [expect.closeTo(0.15, 9), 0.1],
        [expect.closeTo(0.35, 9), 0.1],
        [expect.closeTo(0.25, 9), 0.4],
      ],
    });
    // Moving left by more than the nearest point allows: every point moves by the same shortened amount.
    expect(translateRegion(path, -0.5, 0, 200, 100)).toEqual({
      kind: 'path',
      points: [
        [expect.closeTo(0, 9), 0.1],
        [expect.closeTo(0.2, 9), 0.1],
        [expect.closeTo(0.1, 9), 0.4],
      ],
    });
  });
});
