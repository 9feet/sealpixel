import { compile, createRegistry, toPipeline } from '@sealpixel/core';
import { describe, expect, it } from 'vitest';
import { allPlugins } from '../src/index.js';

const source = { id: 'img', width: 400, height: 300, hash: '0'.repeat(64) };
const ctx = { logical: source, actual: source, scale: 1, mode: 'truth' as const };

describe('stage order', () => {
  it('grades colour after crop, so it also grades redactions and annotations', () => {
    const registry = createRegistry(allPlugins);
    const log = registry.parseEditLog({
      version: 1,
      source,
      plugins: Object.fromEntries(allPlugins.map((p) => [p.id, p.version])),
      ops: [
        { type: 'finetune.set', id: 'a', params: { vignette: 0.5, clarity: 0.3 } },
        { type: 'filter.set', id: 'b', preset: 'sepia', strength: 1 },
        {
          type: 'redact.add',
          id: 'c',
          region: { kind: 'rect', rect: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 } },
          mode: 'mosaic',
          amount: 12,
        },
        {
          type: 'annotate.add',
          id: 'd',
          shape: {
            kind: 'rect',
            rect: { x: 0.5, y: 0.5, width: 0.2, height: 0.2 },
            fill: [1, 0, 0, 1],
          },
        },
        { type: 'crop.set', id: 'e', rect: { x: 0, y: 0, width: 0.5, height: 1 } },
        { type: 'frame.set', id: 'f', style: 'solid', thickness: 10, color: [1, 1, 1, 1] },
        { type: 'resize.set', id: 'g', width: 100 },
      ],
    });
    const stages = toPipeline(compile(log, registry), registry, ctx);
    expect(stages.map((s) => s.name)).toEqual([
      'redact',
      'annotate',
      'crop',
      'color',
      'frame',
      'resize',
    ]);
  });
});
