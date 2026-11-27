import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_FONT, defaultPlugins } from '@sealpixel/plugins';
import { createRenderer, type Renderer, type RenderInput } from '@sealpixel/render';
import { describe, expect, it } from 'vitest';
import { DEMO_LIMITS } from '../src/limits.js';
import { SAMPLES } from '../src/samples.js';
import { WARM_UP_SIDE, warmUp } from '../src/warm-up.js';

const fixtures = join(import.meta.dirname, '..', '..', '..', '..', 'fixtures');
const font = new Uint8Array(readFileSync(join(fixtures, 'assets', 'Roboto-Regular.ttf')));
const fixture = new Uint8Array(readFileSync(join(fixtures, 'images', 'landscape-120x80.png')));
const sample = SAMPLES.get('fixture');

/** The renderer of the handler, and a log of what each render took and gave. */
function spyRenderer() {
  const renderer = createRenderer({
    plugins: defaultPlugins,
    assets: [{ id: DEFAULT_FONT.id, bytes: font }],
    limits: DEMO_LIMITS,
  });
  const calls: { input: RenderInput; mimeType: string; width: number; height: number }[] = [];
  const spy: Renderer = {
    async render(input) {
      const result = await renderer.render(input);
      calls.push({ input, mimeType: result.mimeType, width: result.width, height: result.height });
      return result;
    },
    verify: (input) => renderer.verify(input),
  };
  return { spy, calls };
}

const isPng = (b: Uint8Array) => b[0] === 0x89 && b[1] === 0x50;
const isJpeg = (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8;

describe('warmUp', () => {
  it('runs the PNG decoder, the JPEG decoder and the JPEG encoder through the demo pipeline', async () => {
    if (!sample) throw new Error('no fixture sample');
    const { spy, calls } = spyRenderer();
    const ms = await warmUp(spy, defaultPlugins, {
      bytes: fixture,
      width: sample.width,
      height: sample.height,
    });
    expect(ms).toBeGreaterThan(0);
    expect(calls).toHaveLength(2);
    const [first, second] = calls;
    if (!first || !second) throw new Error('expected two renders');
    expect(isPng(first.input.original)).toBe(true);
    expect(first.mimeType).toBe('image/jpeg');
    expect(Math.max(first.width, first.height)).toBe(WARM_UP_SIDE);
    expect(isJpeg(second.input.original)).toBe(true);
    expect(second.mimeType).toBe('image/jpeg');
    // Every stage the /server page uses, and the source hash check.
    const log = second.input.editLog as { source: { hash?: string }; ops: { type: string }[] };
    expect(log.ops.map((o) => o.type)).toEqual([
      'finetune.set',
      'filter.set',
      'crop.set',
      'redact.add',
      'annotate.add',
    ]);
    expect(log.source.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('rejects when a render fails, so the caller can log it', async () => {
    const { spy } = spyRenderer();
    await expect(
      warmUp(spy, defaultPlugins, { bytes: fixture, width: 99, height: 99 }),
    ).rejects.toMatchObject({ name: 'SOURCE_MISMATCH' });
  });
});
