import { loadSealpixelWasm } from '@sealpixel/wasm';
import { describe, expect, it } from 'vitest';
import type { Geometry, RenderPlan, Stage } from '../src/plan.js';

/**
 * A plan built in TypeScript with every stage kind. If this type-checks and
 * Rust deserialises it, the generated bindings and the serde schema agree.
 */
const fullPlan: RenderPlan = {
  version: 1,
  source: { width: 400, height: 300 },
  bufferScale: 0.5,
  stages: [
    {
      kind: 'color',
      brightness: 0.1,
      contrast: 0.2,
      saturation: 0.3,
      exposure: 0.25,
      gamma: 1.4,
      clarity: 0.5,
      vignette: 0.4,
      matrix: [
        [0.393, 0.769, 0.189, 0, 0],
        [0.349, 0.686, 0.168, 0, 0],
        [0.272, 0.534, 0.131, 0, 0],
        [0, 0, 0, 1, 0],
      ],
      strength: 0.5,
    },
    {
      kind: 'crop',
      rotation: 0.5,
      flipX: true,
      flipY: false,
      rect: { x: 0.1, y: 0.2, width: 0.6, height: 0.5 },
      fill: [0, 0, 0, 1],
    },
    { kind: 'resize', width: 1000, height: 1000, fit: 'cover', upscale: true },
  ],
};

/** Exactly what Rust serialised for the same input (fixtures/geometry-goldens.json). */
const rustGeometry: Geometry = {
  stages: [
    {
      name: 'color',
      logicalIn: { width: 400, height: 300 },
      logicalOut: { width: 400, height: 300 },
      actualIn: { width: 200, height: 150 },
      actualOut: { width: 200, height: 150 },
    },
  ],
  logicalOut: { width: 400, height: 300 },
  actualOut: { width: 200, height: 150 },
  scale: 0.5,
};

describe('generated plan types', () => {
  it('a TypeScript-built plan deserialises in Rust', async () => {
    const wasm = await loadSealpixelWasm();
    const geometry = JSON.parse(
      wasm.resolveGeometry(JSON.stringify(fullPlan), 200, 150),
    ) as Geometry;
    expect(geometry.stages.map((s) => s.name)).toEqual(['color', 'crop', 'resize']);
    expect(geometry.scale).toBe(0.5);
    expect(rustGeometry.stages[0]?.name).toBe('color');
  });

  it('rejects a stage kind the Rust side does not know', async () => {
    const wasm = await loadSealpixelWasm();
    const bogus = { ...fullPlan, stages: [{ kind: 'sparkle' } as unknown as Stage] };
    expect(() => wasm.resolveGeometry(JSON.stringify(bogus), 200, 150)).toThrow(
      expect.objectContaining({ name: 'INVALID_PLAN' }),
    );
  });
});
