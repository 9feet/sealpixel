/**
 * Assisted redaction.
 *
 * A detector proposes regions on the working copy; a person accepts or rejects them;
 * acceptance dispatches an ordinary `redact.add`. The suggestions live in the
 * UI tool, never in the edit log: the log holds decisions, not guesses, and a
 * render must never need the model again. This plugin therefore declares no
 * operations and does no kernel work. It exists so the editor has a plugin id
 * to hang a toolbar button and options on.
 *
 * Nothing here knows about a model. `@sealpixel/plugin-assist/plates` ships a
 * licence-plate detector on top of onnxruntime-web, loaded only when asked.
 */
import type { Rect, RgbaBuffer } from '@sealpixel/core';
import { definePlugin, MAX_AREA_POINTS } from '@sealpixel/plugin-sdk';
import { z } from 'zod';
// letterbox.ts imports no runtime: the ML stays out of this entry.
import { clamp01, MIN_SIDE } from './plates/letterbox.js';

export { MIN_SIDE };

/** One proposed region, in `image` space: 0..1 over the source. */
export interface Detection {
  /** The bounding box. A usable `polygon` replaces it with the box around the polygon. */
  rect: Rect;
  /** 0..1, higher is more confident. */
  score: number;
  /** What the detector thinks it found, for the UI only. */
  label: string;
  /**
   * Optional outline of the object, 3 to {@link MAX_AREA_POINTS} points in
   * `image` space. When it is valid and the redact options allow a `path`, an
   * accepted proposal becomes a path region instead of the rect.
   */
  polygon?: [number, number][] | undefined;
  /** Optional reason why the detector proposes the region, for the UI only. */
  reason?: string | undefined;
}

/**
 * The polygon of a detection when it can become a path region: 3 to
 * {@link MAX_AREA_POINTS} finite points, each in 0..1, with an area above zero.
 * Otherwise null, and the proposal falls back to its rect.
 */
export function usablePolygon(d: Pick<Detection, 'polygon'>): [number, number][] | null {
  const p = d.polygon;
  if (!Array.isArray(p) || p.length < 3 || p.length > MAX_AREA_POINTS) return null;
  for (const q of p) {
    if (!Array.isArray(q) || q.length !== 2) return null;
    for (const v of q) if (!Number.isFinite(v) || v < 0 || v > 1) return null;
  }
  const points = p.map((q): [number, number] => [q[0], q[1]]);
  // A polygon without area would hide nothing: the proposal keeps its rect.
  return Math.abs(signedArea(points)) > MIN_POLYGON_AREA ? points : null;
}

/** Below this area, in image units squared, a polygon counts as flat. */
const MIN_POLYGON_AREA = 1e-9;

function signedArea(points: readonly [number, number][]): number {
  let a = 0;
  for (let i = 0; i < points.length; i++) {
    const [x0, y0] = points[i] as [number, number];
    const [x1, y1] = points[(i + 1) % points.length] as [number, number];
    a += x0 * y1 - x1 * y0;
  }
  return a / 2;
}

/** The bounding box of a polygon, as the rect of its proposal. */
export function polygonBounds(points: readonly [number, number][]): Rect {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/**
 * What a host injects. `image` is the unedited working copy (RGBA8, straight alpha).
 * `options` are the resolved plugin options, so a detector can read its model
 * location from the same JSON the host configured.
 */
export interface Detector {
  detect(
    image: RgbaBuffer,
    ctx: { signal: AbortSignal; options: AssistOptions },
  ): Promise<Detection[]>;
}

/** When the detector runs: on selecting the tool, right after an image loads, or only on request. */
export type AssistRun = 'select' | 'load' | 'manual';

export interface AssistOptions {
  /** When the detector runs. `load` fetches runtime and model at load time. */
  run: AssistRun;
  /** A detection that takes longer fails with a message instead of waiting forever. */
  timeoutMs: number;
  /** Labels to ask for and keep; empty means everything the detector offers. */
  classes: string[];
  /**
   * Proposals below this score are dropped. The default sits between the
   * lowest true plate (0.72) and the highest false positive (0.59) of the
   * measured set; a host with a different detector sets its own.
   */
  minScore: number;
  /** At most this many proposals, best first. */
  maxSuggestions: number;
  /** Where the detector fetches its model, pinned by sha256; `inputSize` picks the export. */
  model: { url: string; sha256: string; inputSize?: number | undefined } | null;
  /** Directory the ML runtime loads its WebAssembly from, with a trailing slash. */
  wasmPaths: string | null;
  /** Grown around each proposed rect or polygon before it becomes a redaction, in image units. */
  padding: number;
  /** Mode of an accepted proposal; null takes the redact plugin's default. */
  mode: 'pixelate' | 'blur' | 'mosaic' | null;
  /** Amount of an accepted proposal in source px; null takes the redact plugin's default. */
  amount: number | null;
  /** Proposals at or above this score are accepted without review; null keeps every decision human. */
  acceptAbove: number | null;
  /** Count of open proposals on the toolbar button. */
  badge: boolean;
  /** Score chip on each proposed box. */
  showScore: boolean;
  /** Proposals can be moved before they are accepted. */
  adjust: boolean;
  /** "Accept all" and "Reject all" in the panel. */
  bulk: boolean;
}

const score = z.number().min(0).max(1);

export const AssistOptionsSchema = z
  .object({
    run: z.enum(['select', 'load', 'manual']),
    timeoutMs: z.number().int().positive(),
    classes: z.array(z.string().min(1)),
    minScore: score,
    maxSuggestions: z.number().int().positive(),
    model: z
      .object({
        url: z.string().min(1),
        sha256: z.string().regex(/^[0-9a-f]{64}$/),
        inputSize: z.number().int().positive().optional(),
      })
      .strict()
      .nullable(),
    wasmPaths: z.string().endsWith('/').nullable(),
    padding: z.number().min(0).max(0.5),
    mode: z.enum(['pixelate', 'blur', 'mosaic']).nullable(),
    // At least 2, as the redact options: a pixelate cell of one pixel shows the pixel.
    amount: z.number().min(2).max(4096).nullable(),
    acceptAbove: score.nullable(),
    badge: z.boolean(),
    showScore: z.boolean(),
    adjust: z.boolean(),
    bulk: z.boolean(),
  })
  .strict();

export const ASSIST_DEFAULT_OPTIONS: AssistOptions = {
  run: 'select',
  timeoutMs: 20_000,
  classes: [],
  minScore: 0.6,
  maxSuggestions: 50,
  model: null,
  wasmPaths: null,
  padding: 0.02,
  mode: null,
  amount: null,
  acceptAbove: null,
  badge: true,
  showScore: true,
  adjust: true,
  bulk: true,
};

export type AssistDoc = Record<string, never>;

declare module '@sealpixel/core' {
  interface DocumentRegistry {
    assist: AssistDoc;
  }
}

/** Grows a rect by `padding` on every side and clamps it to the image. */
export function padRect(rect: Rect, padding: number): Rect {
  const x = clamp01(rect.x - padding);
  const y = clamp01(rect.y - padding);
  const right = clamp01(rect.x + rect.width + padding);
  const bottom = clamp01(rect.y + rect.height + padding);
  return { x, y, width: Math.max(right - x, MIN_SIDE), height: Math.max(bottom - y, MIN_SIDE) };
}

/**
 * A region that covers the polygon and every point within `padding` of it, in
 * both axes, clipped to the image. With a padding above 0 this is the convex
 * hull of the polygon, grown by a square of side `2 * padding` around each
 * point. The result therefore never leaves out a part of the polygon, also for
 * a tilted or concave shape, but a concave shape loses its notches. With a
 * padding of 0 the polygon comes back unchanged. Returns null when the grown
 * region needs more than {@link MAX_AREA_POINTS} points: the caller then uses
 * the padded rect.
 */
export function padPolygon(
  points: readonly [number, number][],
  padding: number,
): [number, number][] | null {
  if (padding <= 0) return points.map((p) => [p[0], p[1]]);
  const corners: [number, number][] = [];
  for (const [x, y] of points) {
    corners.push(
      [x - padding, y - padding],
      [x + padding, y - padding],
      [x + padding, y + padding],
      [x - padding, y + padding],
    );
  }
  const grown = clipToUnit(convexHull(corners));
  return grown.length >= 3 && grown.length <= MAX_AREA_POINTS ? grown : null;
}

/** Andrew's monotone chain. Counter-clockwise in a y-up frame, no repeated points. */
function convexHull(points: [number, number][]): [number, number][] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: [number, number][]) => {
    const out: [number, number][] = [];
    for (const p of list) {
      while (
        out.length >= 2 &&
        cross(
          out[out.length - 2] as [number, number],
          out[out.length - 1] as [number, number],
          p,
        ) <= 0
      )
        out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

/** Clips a convex polygon to 0..1 in both axes (Sutherland-Hodgman). */
function clipToUnit(poly: [number, number][]): [number, number][] {
  const edges: [0 | 1, number, 1 | -1][] = [
    [0, 0, 1],
    [0, 1, -1],
    [1, 0, 1],
    [1, 1, -1],
  ];
  let out = poly;
  for (const [axis, limit, sign] of edges) {
    const inside = (p: [number, number]) => sign * (p[axis] - limit) >= 0;
    const next: [number, number][] = [];
    for (let i = 0; i < out.length; i++) {
      const a = out[i] as [number, number];
      const b = out[(i + 1) % out.length] as [number, number];
      if (inside(a)) next.push(a);
      if (inside(a) !== inside(b)) {
        const t = (limit - a[axis]) / (b[axis] - a[axis]);
        const q: [number, number] = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
        q[axis] = limit;
        next.push([clamp01(q[0]), clamp01(q[1])]);
      }
    }
    out = next;
  }
  return out;
}

/**
 * Keeps what passes the options: the wanted classes (all, when `classes` is
 * empty), at or above `minScore`, best first, at most `maxSuggestions`.
 */
export function filterDetections(
  list: readonly Detection[],
  options: Pick<AssistOptions, 'minScore' | 'classes' | 'maxSuggestions'>,
): Detection[] {
  return list
    .filter((d) => d.score >= options.minScore)
    .filter((d) => options.classes.length === 0 || options.classes.includes(d.label))
    .sort((a, b) => b.score - a.score)
    .slice(0, options.maxSuggestions);
}

/** The redact options an accepted suggestion takes its mode and amount from. */
export interface RedactDefaults {
  defaultMode: 'pixelate' | 'blur' | 'mosaic';
  defaultAmount: number;
}

/** A path region, as {@link toRedactAdd} takes it in place of a rect. */
export interface PathArea {
  kind: 'path';
  points: [number, number][];
}

/**
 * The operation an accepted suggestion becomes. Exactly the fields a
 * hand-drawn region carries — nothing about a model, a score, a label or a
 * reason — so the log cannot tell the two apart. A rect gives a rect region,
 * a {@link PathArea} gives a path region.
 */
type RedactAddOp<R> = {
  type: 'redact.add';
  id: string;
  region: R;
  mode: 'pixelate' | 'blur' | 'mosaic';
  amount: number;
};
type ModeOverride = Pick<AssistOptions, 'mode' | 'amount'>;

export function toRedactAdd(
  area: Rect,
  redact: RedactDefaults,
  id: string,
  override?: ModeOverride,
): RedactAddOp<{ kind: 'rect'; rect: Rect }>;
export function toRedactAdd(
  area: PathArea,
  redact: RedactDefaults,
  id: string,
  override?: ModeOverride,
): RedactAddOp<PathArea>;
export function toRedactAdd(
  area: Rect | PathArea,
  redact: RedactDefaults,
  id: string,
  override?: ModeOverride,
): RedactAddOp<{ kind: 'rect'; rect: Rect } | PathArea>;
export function toRedactAdd(
  area: Rect | PathArea,
  redact: RedactDefaults,
  id: string,
  override: ModeOverride = { mode: null, amount: null },
): RedactAddOp<{ kind: 'rect'; rect: Rect } | PathArea> {
  return {
    type: 'redact.add',
    id,
    region:
      'kind' in area && area.kind === 'path'
        ? { kind: 'path', points: area.points }
        : { kind: 'rect', rect: area as Rect },
    mode: override.mode ?? redact.defaultMode,
    amount: override.amount ?? redact.defaultAmount,
  };
}

export const assistPlugin = definePlugin({
  id: 'assist',
  version: 1,
  operations: [],
  initialDocument: {} as AssistDoc,
  // Before redact, where the accepted regions land. Never planned: `toPlan`
  // returns null, so no stage exists and the kernel never runs.
  stage: { name: 'assist', order: 190 },
  toPlan: () => null,
  kernel: { kind: 'js', run: (image) => image },
  options: {
    schema: AssistOptionsSchema,
    defaults: ASSIST_DEFAULT_OPTIONS,
    describe: {
      run: 'When the detector runs: select (the tool is chosen), load (right after an image loads; fetches runtime and model then), manual (only on request).',
      timeoutMs: 'A detection that takes longer fails with a message instead of waiting forever.',
      classes: 'Labels to ask for and keep; empty means everything the detector offers.',
      minScore: 'Proposals below this score are dropped (0..1).',
      maxSuggestions: 'At most this many proposals, best first.',
      model:
        'Where the detector fetches its model: { url, sha256, inputSize? }. The SDK ships no weights.',
      wasmPaths: 'Directory the ML runtime loads its WebAssembly from, with a trailing slash.',
      padding:
        'Grown around each proposed rect or polygon before it becomes a redaction, in image units.',
      mode: 'Mode of an accepted proposal; null takes the redact default.',
      amount:
        'Amount of an accepted proposal in source px, at least 2; null takes the redact default.',
      acceptAbove:
        'Proposals at or above this score are accepted without review; null keeps every decision human.',
      badge: 'Count of open proposals on the toolbar button.',
      showScore: 'Score chip on each proposed box.',
      adjust: 'Proposals can be moved before they are accepted.',
      bulk: '"Accept all" and "Reject all" in the panel.',
    },
  },
});
