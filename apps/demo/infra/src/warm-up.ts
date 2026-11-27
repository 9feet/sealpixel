/**
 * A render at init, so the first request of a container runs optimised code.
 *
 * V8 compiles WebAssembly lazily with its baseline compiler (Liftoff) and
 * tiers a function up to TurboFan only after that function has done enough
 * work. Without a warm-up, the first request of a container does that work on
 * a large image: on an Apple M2 the first render of a 47 MP sample (since
 * removed from the manifest) took 4.0 s and the second 2.6 s. After this
 * warm-up the first took 2.6 s as well.
 * See "Cold start" in the README for the numbers.
 *
 * The warm-up renders the /parity fixture (a 120 × 80 PNG) through the demo
 * pipeline, upscaled to 512 px, into a JPEG, and renders that JPEG through the
 * pipeline again. So it runs the PNG and the JPEG decoder, every stage the
 * /server page uses, and the JPEG encoder. 512 px is where the first render
 * reached the second: 256 px left it about 50 ms slower, 2048 px bought
 * nothing more.
 */
import type { Renderer } from '@sealpixel/render';

/** Operations in normalised coordinates, so the log fits any source size. */
const DEMO_OPS = [
  {
    type: 'finetune.set',
    id: 'warm-a',
    params: { exposure: 0.2, contrast: 0.15, saturation: 0.1, clarity: 0.3, vignette: 0.4 },
  },
  { type: 'filter.set', id: 'warm-b', preset: 'vintage', strength: 0.7 },
  {
    type: 'crop.set',
    id: 'warm-c',
    rotation: 0.12,
    rect: { x: 0.08, y: 0.08, width: 0.84, height: 0.84 },
  },
  {
    type: 'redact.add',
    id: 'warm-d',
    region: { kind: 'rect', rect: { x: 0.4, y: 0.45, width: 0.2, height: 0.1 } },
    mode: 'pixelate',
    amount: 24,
  },
  {
    type: 'annotate.add',
    id: 'warm-e',
    shape: {
      kind: 'text',
      rect: { x: 0.05, y: 0.75, width: 0.9, height: 0.2 },
      text: 'Sealpixel',
      font: 'font.roboto',
      size: 48,
      color: [1, 1, 1, 1],
      background: [0, 0, 0, 0.6],
      padding: 8,
    },
  },
];

const OUTPUT = { format: 'image/jpeg', quality: 0.85 } as const;

export interface WarmUpSource {
  bytes: Uint8Array;
  width: number;
  height: number;
}

/** The longest side of the intermediate JPEG. */
export const WARM_UP_SIDE = 512;

/**
 * Runs two small renders and returns how long they took, in ms. `plugins` are
 * the plugins the renderer was created with. A failure rejects: the caller
 * decides whether a cold container may still serve.
 */
export async function warmUp(
  renderer: Renderer,
  plugins: readonly { id: string; version: number }[],
  source: WarmUpSource,
): Promise<number> {
  const started = performance.now();
  const versions = Object.fromEntries(plugins.map((p) => [p.id, p.version]));
  const log = (width: number, height: number, hash: string | undefined, ops: unknown[]) => ({
    version: 1,
    source: { id: 'warm-up', width, height, ...(hash ? { hash } : {}) },
    plugins: versions,
    ops,
  });
  const jpeg = await renderer.render({
    original: source.bytes,
    editLog: log(source.width, source.height, undefined, [
      ...DEMO_OPS,
      { type: 'resize.set', id: 'warm-f', width: WARM_UP_SIDE, upscale: true },
    ]),
    output: OUTPUT,
  });
  await renderer.render({
    original: jpeg.bytes,
    editLog: log(jpeg.width, jpeg.height, jpeg.hash, DEMO_OPS),
    output: OUTPUT,
  });
  return performance.now() - started;
}
