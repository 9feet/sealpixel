/**
 * fast-check arbitraries for edit logs built from the first-party plugins.
 * Values stay inside each schema's accepted range so generated logs are valid;
 * `invalidOp` produces out-of-range values for negative tests.
 */
import type { EditLog, Operation, SourceDescriptor } from '@sealpixel/core';
import fc from 'fast-check';

const unit = fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true });
const signed = fc.double({ min: -1, max: 1, noNaN: true, noDefaultInfinity: true });
const id = fc.uuid();

const rect = fc
  .tuple(unit, unit, unit, unit)
  .map(([x0, y0, x1, y1]) => {
    const x = Math.min(x0, x1);
    const y = Math.min(y0, y1);
    const width = Math.max(Math.abs(x1 - x0), 0.01);
    const height = Math.max(Math.abs(y1 - y0), 0.01);
    return { x: Math.min(x, 1 - width), y: Math.min(y, 1 - height), width, height };
  })
  .filter((r) => r.x >= 0 && r.y >= 0);

const color = fc.tuple(unit, unit, unit, unit);
const matrixRow = fc.tuple(signed, signed, signed, signed, signed);

export const opArbitrary: fc.Arbitrary<Operation> = fc.oneof(
  fc.record({
    type: fc.constant('crop.set' as const),
    id,
    rotation: fc.option(fc.double({ min: -7, max: 7, noNaN: true, noDefaultInfinity: true }), {
      nil: undefined,
    }),
    flipX: fc.option(fc.boolean(), { nil: undefined }),
    flipY: fc.option(fc.boolean(), { nil: undefined }),
    rect: fc.option(rect, { nil: undefined }),
  }),
  fc.record({ type: fc.constant('crop.reset' as const), id }),
  fc.record({ type: fc.constant('fill.set' as const), id, color: fc.option(color, { nil: null }) }),
  fc.record({
    type: fc.constant('finetune.set' as const),
    id,
    params: fc.record(
      {
        brightness: signed,
        contrast: signed,
        saturation: signed,
        exposure: fc.double({ min: -3, max: 3, noNaN: true, noDefaultInfinity: true }),
        gamma: fc.double({ min: 0.1, max: 10, noNaN: true, noDefaultInfinity: true }),
        clarity: signed,
        vignette: signed,
      },
      { requiredKeys: [] },
    ),
  }),
  fc.record({ type: fc.constant('finetune.reset' as const), id }),
  fc.record({
    type: fc.constant('filter.set' as const),
    id,
    preset: fc.constantFrom('grayscale', 'sepia', 'vintage', 'cool', 'warm', 'invert', null),
    strength: fc.option(unit, { nil: undefined }),
  }),
  fc.record({
    type: fc.constant('filter.set' as const),
    id,
    preset: fc.constant('custom'),
    matrix: fc.tuple(matrixRow, matrixRow, matrixRow, matrixRow),
    strength: fc.option(unit, { nil: undefined }),
  }),
  fc.record({
    type: fc.constant('resize.set' as const),
    id,
    width: fc.option(fc.integer({ min: 1, max: 256 }), { nil: undefined }),
    height: fc.option(fc.integer({ min: 1, max: 256 }), { nil: undefined }),
    fit: fc.option(fc.constantFrom('contain', 'cover', 'fill'), { nil: undefined }),
    upscale: fc.option(fc.boolean(), { nil: undefined }),
  }),
  fc.record({ type: fc.constant('resize.clear' as const), id }),
) as fc.Arbitrary<Operation>;

/** Ops that must fail schema validation. */
export const invalidOpArbitrary: fc.Arbitrary<unknown> = fc.oneof(
  fc.record({
    type: fc.constant('finetune.set'),
    id,
    params: fc.record({ brightness: fc.constant(5) }),
  }),
  fc.record({ type: fc.constant('crop.set'), id, rotation: fc.constant(Number.NaN) }),
  fc.record({ type: fc.constant('resize.set'), id, width: fc.constant(0) }),
  fc.record({ type: fc.constant('filter.set'), id, preset: fc.constant('sparkle') }),
  fc.record({ type: fc.constant('fill.set'), id, color: fc.constant([2, 0, 0, 1]) }),
  fc.record({ type: fc.constant('crop.set'), id, bogus: fc.constant(1) }),
  fc.record({ type: fc.constant('nope.op'), id }),
);

export function editLogArbitrary(
  source: SourceDescriptor,
  plugins: Record<string, number>,
  maxOps = 8,
): fc.Arbitrary<EditLog> {
  return fc
    .uniqueArray(opArbitrary, { maxLength: maxOps, selector: (op) => op.id })
    .map((ops) => ({ version: 1 as const, source, plugins, ops }));
}
