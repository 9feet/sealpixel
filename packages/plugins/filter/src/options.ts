import { z } from 'zod';
import { type ColorMatrix, ColorMatrixSchema, FILTER_PRESETS } from './presets.js';

/** A preset the tool offers. Built-in names refer to `FILTER_PRESETS`; custom ones carry their matrix. */
export type FilterPresetOption =
  | string
  | { name: string; label?: string | undefined; matrix: ColorMatrix };

export interface FilterOptions {
  /**
   * Presets in display order. Built-in names or `{ name, label, matrix }` for
   * a custom matrix. A custom preset is written to the edit log as
   * `preset: 'custom'` with its matrix, so the server needs no options to
   * render it.
   */
  presets: FilterPresetOption[];
  /** Applied when the editor loads a source without a filter op. `null` = none. */
  defaultPreset: string | null;
  /** Initial blend strength for a newly chosen preset, 0..1. */
  defaultStrength: number;
  /** Show a blend strength slider (off by default; defaultStrength applies). */
  strength: boolean;
  /** Bounds of the strength slider. */
  strengthRange: { min: number; max: number; step: number };
  /** Render a live thumbnail per preset instead of a text button. */
  thumbnails: boolean;
  /** Reject edit logs that pick a preset outside `presets` (client and server). Off, options only shape the UI. */
  enforce: boolean;
}

const builtin = Object.keys(FILTER_PRESETS);

export const FilterOptionsSchema = z
  .object({
    presets: z
      .array(
        z.union([
          z.string().refine((n) => builtin.includes(n), {
            message: `built-in preset must be one of ${builtin.join(', ')}`,
          }),
          z
            .object({
              name: z
                .string()
                .min(1)
                .refine(
                  (n) => n !== 'custom' && !builtin.includes(n),
                  'custom preset name clashes with a built-in',
                ),
              label: z.string().min(1).optional(),
              matrix: ColorMatrixSchema,
            })
            .strict(),
        ]),
      )
      .min(1),
    defaultPreset: z.string().nullable(),
    defaultStrength: z.number().min(0).max(1),
    strength: z.boolean(),
    strengthRange: z
      .object({ min: z.number().min(0), max: z.number().max(1), step: z.number().positive() })
      .strict()
      .refine((r) => r.min < r.max, 'min must be below max'),
    thumbnails: z.boolean(),
    enforce: z.boolean(),
  })
  .strict()
  .refine(
    (o) => o.defaultPreset === null || o.presets.some((p) => presetName(p) === o.defaultPreset),
    'defaultPreset must be one of presets',
  );

export const FILTER_DEFAULT_OPTIONS: FilterOptions = {
  presets: ['grayscale', 'sepia', 'vintage', 'cool', 'warm', 'invert'],
  defaultPreset: null,
  defaultStrength: 1,
  strength: false,
  strengthRange: { min: 0, max: 1, step: 0.01 },
  thumbnails: true,
  enforce: false,
};

export const FILTER_OPTIONS_DESCRIBE: Record<keyof FilterOptions, string> = {
  presets: 'Presets in display order: built-in names or custom { name, label, matrix }.',
  defaultPreset: 'Preset applied to a freshly loaded image, or null.',
  defaultStrength: 'Blend strength a newly chosen preset starts with (0..1).',
  strength:
    'Show a blend strength slider. Off by default: the strength comes from defaultStrength.',
  strengthRange:
    'Bounds and step of the strength slider when shown; with enforce, the accepted range.',
  thumbnails: 'Render a live thumbnail per preset instead of a text button. On by default.',
  enforce:
    'Reject logs whose preset is not in `presets`; custom presets must match a configured matrix.',
};

export function presetName(p: FilterPresetOption): string {
  return typeof p === 'string' ? p : p.name;
}

/** The matrix a preset option resolves to. */
export function presetMatrix(p: FilterPresetOption): ColorMatrix {
  return typeof p === 'string' ? (FILTER_PRESETS[p] as ColorMatrix) : p.matrix;
}

export function presetLabelKey(p: FilterPresetOption): { key: string; literal?: string } {
  if (typeof p === 'string') return { key: `filter.${p}` };
  return { key: `filter.${p.name}`, literal: p.label ?? p.name };
}
