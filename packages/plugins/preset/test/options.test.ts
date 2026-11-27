import { configurePlugins, createRegistry, SealpixelError } from '@sealpixel/core';
import { describe, expect, it } from 'vitest';
import {
  allPlugins,
  assistPlugin,
  cropPlugin,
  defaultPlugins,
  filterPlugin,
  finetunePlugin,
  IDENTITY_CROP,
  redactPlugin,
  renderingPlugins,
  resizePlugin,
  stickerPlugin,
  watermarkPlugin,
} from '../src/index.js';

const source = { id: 'img', width: 400, height: 300 };
const planCtx = {
  logical: { width: 400, height: 300 },
  actual: { width: 400, height: 300 },
  scale: 1,
  mode: 'truth' as const,
};
const log = (ops: unknown[], plugins: Record<string, number> = {}) => ({
  version: 1,
  source,
  plugins,
  ops,
});

describe('plugin options', () => {
  it('configure merges over defaults and validates the whole object', () => {
    const p = filterPlugin.configure({ presets: ['sepia'], defaultStrength: 0.5 });
    expect(p.options.presets).toEqual(['sepia']);
    expect(p.options.defaultStrength).toBe(0.5);
    expect(p.options.strength).toBe(false); // untouched default: no slider
    expect(filterPlugin.options.presets.length).toBeGreaterThan(1); // original untouched
    expect(() => filterPlugin.configure({ presets: ['nope'] })).toThrow(/built-in preset/);
    expect(() => filterPlugin.configure({ unknown: 1 } as never)).toThrow(/Unrecognized|unknown/i);
    expect(() => filterPlugin.configure({ defaultPreset: 'warm', presets: ['sepia'] })).toThrow(
      /defaultPreset/,
    );
  });

  it('configurePlugins applies a map and rejects unknown ids', () => {
    const plugins = configurePlugins(defaultPlugins, { filter: { presets: ['grayscale'] } });
    const filter = plugins.find((p) => p.id === 'filter');
    expect(filter).toBeDefined();
    expect((filter!.options as { presets: string[] }).presets).toEqual(['grayscale']);
    expect(() => configurePlugins(defaultPlugins, { nope: {} })).toThrow(SealpixelError);
    expect(configurePlugins(defaultPlugins, null)).toBe(defaultPlugins);
  });

  it('parseEditLog rejects a preset outside the configured list', () => {
    const registry = createRegistry(
      configurePlugins(defaultPlugins, { filter: { presets: ['grayscale'], enforce: true } }),
    );
    expect(() =>
      registry.parseEditLog(log([{ type: 'filter.set', id: '1', preset: 'sepia' }])),
    ).toThrow(/OPTION_VIOLATION|not offered/);
    expect(
      registry.parseEditLog(log([{ type: 'filter.set', id: '1', preset: 'grayscale' }])).ops,
    ).toHaveLength(1);
    // A custom matrix passes only when it matches a configured preset.
    const custom = filterPlugin.options.presets;
    void custom;
    const brand = createRegistry([
      filterPlugin.configure({
        enforce: true,
        presets: [
          {
            name: 'brand',
            matrix: [
              [1, 0, 0, 0, 0],
              [0, 1, 0, 0, 0],
              [0, 0, 1, 0, 0],
              [0, 0, 0, 1, 0],
            ],
          },
        ],
      }),
    ]);
    expect(() =>
      brand.parseEditLog(
        log([
          {
            type: 'filter.set',
            id: '1',
            preset: 'custom',
            matrix: [
              [0.5, 0, 0, 0, 0],
              [0, 1, 0, 0, 0],
              [0, 0, 1, 0, 0],
              [0, 0, 0, 1, 0],
            ],
          },
        ]),
      ),
    ).toThrow(/custom matrix/);
  });

  it('crop constraints: rotation, flips, aspects and minimum size', () => {
    const registry = createRegistry([
      cropPlugin.configure({
        enforce: true,
        rotation: false,
        flip: false,
        aspects: [{ label: 'square', value: 1 }],
        minSize: { width: 100, height: 100 },
      }),
    ]);
    const bad = (op: Record<string, unknown>) =>
      expect(() => registry.parseEditLog(log([{ type: 'crop.set', id: '1', ...op }]))).toThrow(
        SealpixelError,
      );
    bad({ rotation: 0.2 });
    bad({ flipX: true });
    bad({ aspect: 16 / 9 });
    bad({ rect: { x: 0, y: 0, width: 0.1, height: 0.1 } }); // 40×30 px < 100×100
    expect(
      registry.parseEditLog(
        log([
          { type: 'crop.set', id: '1', aspect: 1, rect: { x: 0, y: 0, width: 0.5, height: 0.5 } },
        ]),
      ).ops,
    ).toHaveLength(1);
  });

  it('finetune: hidden controls and ranges are enforced', () => {
    const registry = createRegistry([
      finetunePlugin.configure({
        enforce: true,
        controls: ['brightness'],
        ranges: { brightness: { min: -0.5, max: 0.5, step: 0.1 } },
      }),
    ]);
    expect(() =>
      registry.parseEditLog(log([{ type: 'finetune.set', id: '1', params: { contrast: 0.1 } }])),
    ).toThrow(/not offered/);
    expect(() =>
      registry.parseEditLog(log([{ type: 'finetune.set', id: '1', params: { brightness: 0.9 } }])),
    ).toThrow(/within/);
  });

  it('redact, resize and sticker constraints', () => {
    // Sticker is not in the default set; a host that wants it adds the plugin.
    const registry = createRegistry(
      configurePlugins([...defaultPlugins, stickerPlugin], {
        redact: { modes: ['blur'], defaultMode: 'blur', enforce: true },
        resize: { max: { width: 800, height: 800 }, upscale: false, enforce: true },
        sticker: { upload: false, library: [], max: 1, enforce: true },
      }),
    );
    const rect = { kind: 'rect', rect: { x: 0, y: 0, width: 0.5, height: 0.5 } };
    expect(() =>
      registry.parseEditLog(
        log([{ type: 'redact.add', id: '1', region: rect, mode: 'pixelate', amount: 12 }]),
      ),
    ).toThrow(/mode/);
    expect(() =>
      registry.parseEditLog(log([{ type: 'resize.set', id: '1', width: 2000 }])),
    ).toThrow(/exceeds/);
    expect(() =>
      registry.parseEditLog(log([{ type: 'resize.set', id: '1', width: 100, upscale: true }])),
    ).toThrow(/upscal/);
    expect(() =>
      registry.parseEditLog(
        log([
          {
            type: 'sticker.add',
            id: '1',
            asset: 'sticker.x',
            rect: { x: 0, y: 0, width: 0.2, height: 0.2 },
          },
        ]),
      ),
    ).toThrow(/uploads are disabled/);
    void redactPlugin;
    void resizePlugin;
  });

  it('a locked watermark must be present and unchanged; initialOps seed it', () => {
    const source = {
      kind: 'text' as const,
      text: '© ACME',
      font: 'font.roboto',
      color: [1, 1, 1, 1] as [number, number, number, number],
    };
    const locked = watermarkPlugin.configure({
      lock: true,
      defaults: { source, anchor: 'br', opacity: 0.5 },
    });
    const registry = createRegistry([locked]);
    const seeded = registry.initialOps({ id: 'img', width: 400, height: 300 });
    expect(seeded).toHaveLength(1);
    expect(seeded[0]).toMatchObject({ type: 'watermark.set', anchor: 'br', opacity: 0.5 });
    // Empty document violates; the seeded op satisfies.
    expect(registry.validateDocument(registry.initialDocument(), source as never)).toHaveLength(1);
    const parsed = registry.parseEditLog(log([{ ...seeded[0], id: 'w1' }]));
    expect(parsed.ops).toHaveLength(1);
    expect(() => registry.parseEditLog(log([{ type: 'watermark.clear', id: '2' }]))).toThrow(
      /locked/,
    );
    expect(() =>
      registry.parseEditLog(
        log([
          { ...seeded[0], id: 'w1' },
          { type: 'watermark.set', id: 'w2', opacity: 0.1 },
        ]),
      ),
    ).toThrow(/locked/);
  });

  it('circle crop: initialOps seed the mask, the plan carries it, deviations are rejected', () => {
    const round = cropPlugin.configure({ shape: 'circle', enforce: true });
    const registry = createRegistry([round]);
    const seeded = registry.initialOps(source);
    // 400 by 300: the centred 300 by 300 square.
    expect(seeded).toEqual([
      {
        type: 'crop.set',
        aspect: 1,
        mask: 'circle',
        rect: { x: 0.125, y: 0, width: 0.75, height: 1 },
      },
    ]);
    const parsed = registry.parseEditLog(log([{ ...seeded[0], id: 'c' }]));
    const slice = (parsed.ops[0] as { mask: string }).mask;
    expect(slice).toBe('circle');
    expect(() => registry.parseEditLog(log([{ type: 'crop.set', id: 'x', mask: 'none' }]))).toThrow(
      /circle/,
    );
    expect(() =>
      registry.parseEditLog(log([{ type: 'crop.set', id: 'x', aspect: 16 / 9 }])),
    ).toThrow(/square/);
    // toPlan emits the mask only when set, so existing plans stay byte-identical.
    const plain = cropPlugin.toPlan(
      { ...IDENTITY_CROP, rect: { x: 0, y: 0, width: 0.5, height: 0.5 } },
      planCtx,
    );
    expect(plain).not.toHaveProperty('mask');
    const masked = cropPlugin.toPlan({ ...IDENTITY_CROP, mask: 'circle' }, planCtx);
    expect(masked).toMatchObject({ mask: 'circle' });
    // crop.reset would drop the mask; with reset disabled it is refused for that reason too.
    expect(() => registry.parseEditLog(log([{ type: 'crop.reset', id: 'r' }]))).toThrow(
      /round mask/,
    );
    const noReset = createRegistry([cropPlugin.configure({ reset: false, enforce: true })]);
    expect(() => noReset.parseEditLog(log([{ type: 'crop.reset', id: 'r' }]))).toThrow(/disabled/);
  });
});

describe('the plugin sets', () => {
  it('keeps assist out of defaultPlugins and in allPlugins', () => {
    expect(defaultPlugins.map((p) => p.id)).not.toContain('assist');
    expect(allPlugins.map((p) => p.id)).toContain('assist');
    expect(assistPlugin.operations).toHaveLength(0);
  });

  it('ignores operation-less plugins when comparing what a renderer needs', () => {
    const withAssist = renderingPlugins([...defaultPlugins, assistPlugin]);
    expect(withAssist.map((p) => p.id)).toEqual(defaultPlugins.map((p) => p.id));
    expect(renderingPlugins([...defaultPlugins, stickerPlugin])).toHaveLength(
      defaultPlugins.length + 1,
    );
  });
});
