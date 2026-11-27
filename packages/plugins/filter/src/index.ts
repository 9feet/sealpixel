import type { OperationBase } from '@sealpixel/core';
import { defineOperation, definePlugin, operationBaseShape } from '@sealpixel/plugin-sdk';
import { z } from 'zod';
import {
  FILTER_DEFAULT_OPTIONS,
  FILTER_OPTIONS_DESCRIBE,
  type FilterOptions,
  FilterOptionsSchema,
  presetMatrix,
  presetName,
} from './options.js';
import { type ColorMatrix, ColorMatrixSchema, FILTER_PRESETS } from './presets.js';

export {
  FILTER_DEFAULT_OPTIONS,
  type FilterOptions,
  FilterOptionsSchema,
  type FilterPresetOption,
  presetLabelKey,
  presetMatrix,
  presetName,
} from './options.js';
export { type ColorMatrix, ColorMatrixSchema, FILTER_PRESETS } from './presets.js';

export interface FilterDoc {
  /** Preset name, `'custom'` when `matrix` was given directly, or null. */
  preset: string | null;
  matrix: ColorMatrix | null;
  /** 0..1 blend between identity and the matrix. */
  strength: number;
}

export interface FilterSetOp extends OperationBase<'filter.set'> {
  /** A preset name from `FILTER_PRESETS`, or `'custom'` with `matrix`, or null to clear. */
  preset: string | null;
  matrix?: ColorMatrix | undefined;
  strength?: number | undefined;
}

declare module '@sealpixel/core' {
  interface OperationRegistry {
    'filter.set': FilterSetOp;
  }
  interface DocumentRegistry {
    filter: FilterDoc;
  }
}

export const filterSet = defineOperation<FilterDoc, FilterSetOp>({
  type: 'filter.set',
  schema: z
    .object({
      type: z.literal('filter.set'),
      ...operationBaseShape,
      preset: z.string().nullable(),
      matrix: ColorMatrixSchema.optional(),
      strength: z.number().min(0).max(1).optional(),
    })
    .strict()
    .refine(
      (op) =>
        op.preset === null || op.preset === 'custom'
          ? true
          : Object.hasOwn(FILTER_PRESETS, op.preset),
      'unknown preset',
    )
    .refine(
      (op) => op.preset !== 'custom' || op.matrix !== undefined,
      'custom preset needs a matrix',
    ),
  reduce: (slice, op) => {
    if (op.preset === null)
      return { preset: null, matrix: null, strength: op.strength ?? slice.strength };
    const matrix =
      op.preset === 'custom'
        ? (op.matrix as ColorMatrix)
        : (FILTER_PRESETS[op.preset] as ColorMatrix);
    return { preset: op.preset, matrix, strength: op.strength ?? slice.strength };
  },
});

const sameMatrix = (a: ColorMatrix, b: ColorMatrix) =>
  a.every((row, i) => row.every((v, j) => Math.abs(v - (b[i] as number[])[j]!) < 1e-9));

export const filterPlugin = definePlugin({
  id: 'filter',
  version: 1,
  operations: [filterSet],
  initialDocument: { preset: null, matrix: null, strength: 1 } as FilterDoc,
  // Merged into finetune's colour stage, after crop (see finetune).
  stage: { name: 'color', order: 460 },
  toPlan: (doc) =>
    doc.matrix === null || doc.strength === 0
      ? null
      : { matrix: doc.matrix, strength: doc.strength },
  kernel: { kind: 'core' },
  options: {
    schema: FilterOptionsSchema,
    defaults: FILTER_DEFAULT_OPTIONS,
    describe: FILTER_OPTIONS_DESCRIBE,
  },
  initialOps: ({ options }) => {
    if (options.defaultPreset === null) return [];
    const preset = options.presets.find((p) => presetName(p) === options.defaultPreset);
    if (!preset) return [];
    const op: Omit<FilterSetOp, 'id'> =
      typeof preset === 'string'
        ? { type: 'filter.set', preset, strength: options.defaultStrength }
        : {
            type: 'filter.set',
            preset: 'custom',
            matrix: preset.matrix,
            strength: options.defaultStrength,
          };
    return [op];
  },
  validate: (op, { options }) => {
    if (op.type !== 'filter.set' || !options.enforce) return null;
    const o = op as FilterSetOp;
    if (o.preset === null) return null;
    if (o.preset === 'custom') {
      const ok = options.presets.some(
        (p) => typeof p !== 'string' && o.matrix !== undefined && sameMatrix(p.matrix, o.matrix),
      );
      return ok ? null : 'custom matrix is not one of the configured presets';
    }
    return options.presets.some((p) => presetName(p) === o.preset)
      ? null
      : `preset "${o.preset}" is not offered by this editor`;
  },
});

/** The matrix behind a configured preset, for tools that build ops. */
export function matrixForPreset(options: FilterOptions, name: string): ColorMatrix | null {
  const p = options.presets.find((x) => presetName(x) === name);
  return p ? presetMatrix(p) : null;
}
