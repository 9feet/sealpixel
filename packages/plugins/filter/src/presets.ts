import { z } from 'zod';

/** 4x5 colour matrix: rows r, g, b, a; columns r, g, b, a, offset. */
export type ColorMatrix = [
  [number, number, number, number, number],
  [number, number, number, number, number],
  [number, number, number, number, number],
  [number, number, number, number, number],
];

const A: [number, number, number, number, number] = [0, 0, 0, 1, 0];

/** Built-in presets. Values are part of the wire contract: never edit, add new names. */
export const FILTER_PRESETS: Readonly<Record<string, ColorMatrix>> = {
  grayscale: [
    [0.2126, 0.7152, 0.0722, 0, 0],
    [0.2126, 0.7152, 0.0722, 0, 0],
    [0.2126, 0.7152, 0.0722, 0, 0],
    A,
  ],
  sepia: [[0.393, 0.769, 0.189, 0, 0], [0.349, 0.686, 0.168, 0, 0], [0.272, 0.534, 0.131, 0, 0], A],
  vintage: [
    [0.62, 0.32, 0.06, 0, 0.03],
    [0.22, 0.65, 0.13, 0, 0.02],
    [0.16, 0.24, 0.5, 0, 0.05],
    A,
  ],
  cool: [[0.9, 0, 0, 0, 0], [0, 1, 0, 0, 0], [0, 0, 1.1, 0, 0.02], A],
  warm: [[1.1, 0, 0, 0, 0.02], [0, 1, 0, 0, 0], [0, 0, 0.9, 0, 0], A],
  invert: [[-1, 0, 0, 0, 1], [0, -1, 0, 0, 1], [0, 0, -1, 0, 1], A],
};

const row = z.tuple([z.number(), z.number(), z.number(), z.number(), z.number()]);
export const ColorMatrixSchema = z.tuple([row, row, row, row]);
