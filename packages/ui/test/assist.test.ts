import { createRegistry, SealpixelError } from '@sealpixel/core';
import {
  ASSIST_DEFAULT_OPTIONS,
  type AssistOptions,
  type Detection,
  type Detector,
  redactPlugin,
} from '@sealpixel/plugins';
import { describe, expect, it, vi } from 'vitest';
import type { UiToolContext } from '../src/tool.js';
import {
  createAssistController,
  createAssistTool,
  initialState,
  proposed,
  reduce,
} from '../src/tools/assist.js';

const rect = (x: number) => ({ x, y: 0.5, width: 0.1, height: 0.05 });
const two: Detection[] = [
  { rect: rect(0.1), score: 0.9, label: 'plate' },
  { rect: rect(0.6), score: 0.7, label: 'plate' },
];
/** Key of the i-th suggestion; the reducer assigns them. */
const keyAt = (items: readonly { key: number }[], i: number) => items[i]?.key as number;

describe('assist reducer', () => {
  it('moves through the lifecycle', () => {
    let s = reduce(initialState, { type: 'source', key: 'a' });
    s = reduce(s, { type: 'start' });
    expect(s.status).toBe('loading');
    s = reduce(s, { type: 'detecting' });
    s = reduce(s, { type: 'results', detections: two });
    expect(s.status).toBe('done');
    expect(proposed(s)).toHaveLength(2);
    s = reduce(s, { type: 'accept', key: keyAt(s.items, 0) });
    s = reduce(s, { type: 'reject', key: keyAt(s.items, 1) });
    expect(proposed(s)).toHaveLength(0);
    expect(s.items.map((i) => i.decision)).toEqual(['accepted', 'rejected']);
  });

  it('clears everything for a new source and keeps it for the same one', () => {
    let s = reduce(initialState, { type: 'source', key: 'a' });
    s = reduce(s, { type: 'results', detections: two });
    expect(reduce(s, { type: 'source', key: 'a' })).toBe(s);
    const fresh = reduce(s, { type: 'source', key: 'b' });
    expect(fresh.items).toHaveLength(0);
    expect(fresh.status).toBe('idle');
  });

  it('accepts and rejects all open proposals only', () => {
    let s = reduce(initialState, { type: 'results', detections: two });
    s = reduce(s, { type: 'reject', key: keyAt(s.items, 0) });
    s = reduce(s, { type: 'acceptAll' });
    expect(s.items.map((i) => i.decision)).toEqual(['rejected', 'accepted']);
  });
});

/** A context with the members the controller touches. */
function fakeContext(
  overrides: Partial<AssistOptions> = {},
  extra: {
    sourceId?: string;
    slowRender?: number;
    registry?: ReturnType<typeof createRegistry>;
    dispatch?: (op: unknown) => void;
    redact?: Record<string, unknown>;
  } = {},
) {
  const dispatch = vi.fn(extra.dispatch);
  const refresh = vi.fn();
  const image = { width: 4, height: 2, data: new Uint8Array(4 * 2 * 4) };
  const session = {
    renderDetached: vi.fn(
      (_t: unknown, o?: { signal?: AbortSignal }) =>
        new Promise<typeof image>((resolve, reject) => {
          const timer = setTimeout(() => resolve(image), extra.slowRender ?? 0);
          o?.signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(o.signal?.reason);
          });
        }),
    ),
    setPreviewTransform: vi.fn(),
    getDocument: () => ({}),
    registry: extra.registry ?? createRegistry([redactPlugin]),
  };
  const assist: AssistOptions = { ...ASSIST_DEFAULT_OPTIONS, padding: 0.01, ...overrides };
  const ctx = {
    session,
    state: { source: { id: extra.sourceId ?? 'img', width: 4, height: 2 }, preview: null },
    document: {},
    dispatch,
    refresh,
    t: (k: string) => k,
    stage: { width: 4, height: 2, zoom: 1, geometry: null, toImage: () => ({ x: 0, y: 0 }) },
    hint: vi.fn(),
    animateNextView: vi.fn(),
    leave: () => {},
    clipPreview: vi.fn(),
    layout: 'wide' as const,
    options: <T>(id: string) =>
      (id === 'assist'
        ? assist
        : id === 'redact'
          ? {
              defaultMode: 'blur',
              defaultAmount: 9,
              shapes: ['rect', 'ellipse', 'path'],
              ...extra.redact,
            }
          : undefined) as T | undefined,
  } as unknown as UiToolContext;
  return { ctx, dispatch, refresh, session };
}

const flush = async () => {
  for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
};

describe('assist controller', () => {
  it('renders the unedited working copy, runs the detector and filters by the options', async () => {
    const detector: Detector = {
      detect: vi.fn(async () => [...two, { rect: rect(0.3), score: 0.2, label: 'plate' }]),
    };
    const c = createAssistController(detector);
    const { ctx, refresh, session } = fakeContext();
    c.syncSource(ctx);
    await c.run(ctx);
    expect(session.renderDetached).toHaveBeenCalledTimes(1);
    const transform = (session.renderDetached.mock.calls[0] as unknown[])[0] as (log: {
      ops: unknown[];
    }) => { ops: unknown[] };
    expect(transform({ ops: [1, 2] }).ops).toEqual([]);
    expect(detector.detect).toHaveBeenCalledTimes(1);
    expect(proposed(c.state())).toHaveLength(2);
    expect(c.state().status).toBe('done');
    expect(refresh).toHaveBeenCalled();
  });

  it('accept dispatches exactly one plain redact.add with the redact defaults', async () => {
    const c = createAssistController({ detect: async () => two });
    const { ctx, dispatch } = fakeContext();
    c.syncSource(ctx);
    await c.run(ctx);
    const first = keyAt(c.state().items, 0);
    c.accept(first, ctx);
    expect(dispatch).toHaveBeenCalledTimes(1);
    const op = dispatch.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(Object.keys(op).sort()).toEqual(['amount', 'id', 'mode', 'region', 'type']);
    expect(op).toMatchObject({
      type: 'redact.add',
      mode: 'blur',
      amount: 9,
      region: { kind: 'rect' },
    });
    const r = (op['region'] as { rect: { x: number; width: number } }).rect;
    expect(r.x).toBeCloseTo(0.09, 6);
    expect(r.width).toBeCloseTo(0.12, 6);
    c.accept(first, ctx);
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('takes mode and amount from the assist options when they are set', async () => {
    const c = createAssistController({ detect: async () => two });
    const { ctx, dispatch } = fakeContext({ mode: 'pixelate', amount: 32 });
    c.syncSource(ctx);
    await c.run(ctx);
    c.accept(keyAt(c.state().items, 0), ctx);
    expect(dispatch.mock.calls[0]?.[0]).toMatchObject({ mode: 'pixelate', amount: 32 });
  });

  it('reject dispatches nothing; acceptAll dispatches one op per open proposal', async () => {
    const c = createAssistController({ detect: async () => two });
    const { ctx, dispatch } = fakeContext();
    c.syncSource(ctx);
    await c.run(ctx);
    c.reject(keyAt(c.state().items, 0), ctx);
    expect(dispatch).not.toHaveBeenCalled();
    c.acceptAll(ctx);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(proposed(c.state())).toHaveLength(0);
  });

  it('accepts on its own above acceptAbove and leaves the rest for review', async () => {
    const c = createAssistController({ detect: async () => two });
    const { ctx, dispatch } = fakeContext({ acceptAbove: 0.8 });
    c.syncSource(ctx);
    await c.run(ctx);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(c.state().items.map((i) => i.decision)).toEqual(['accepted', 'proposed']);
  });

  it('keeps only the wanted classes', async () => {
    const c = createAssistController({
      detect: async () => [...two, { rect: rect(0.3), score: 0.95, label: 'face' }],
    });
    const { ctx } = fakeContext({ classes: ['plate'] });
    c.syncSource(ctx);
    await c.run(ctx);
    expect(c.state().items.map((i) => i.label)).toEqual(['plate', 'plate']);
  });

  it('records a detector failure instead of throwing', async () => {
    const c = createAssistController({
      detect: async () => {
        throw new Error('model missing');
      },
    });
    const { ctx } = fakeContext();
    c.syncSource(ctx);
    await c.run(ctx);
    expect(c.state()).toMatchObject({ status: 'error', error: 'model missing' });
  });

  it('fails with the timeout text when the detection takes too long', async () => {
    const c = createAssistController({ detect: async () => two });
    const { ctx } = fakeContext({ timeoutMs: 5 }, { slowRender: 50 });
    c.syncSource(ctx);
    await c.run(ctx);
    expect(c.state()).toMatchObject({ status: 'error', error: 'assist.timeout' });
  });

  it('forgets the suggestions when another source loads', async () => {
    const c = createAssistController({ detect: async () => two });
    const a = fakeContext({}, { sourceId: 'a' });
    c.syncSource(a.ctx);
    await c.run(a.ctx);
    expect(proposed(c.state())).toHaveLength(2);
    c.syncSource(fakeContext({}, { sourceId: 'b' }).ctx);
    expect(c.state().items).toHaveLength(0);
    expect(c.state().status).toBe('idle');
  });

  it('times out when the detector ignores the signal', async () => {
    // A detector that never settles, for example one stuck loading its model.
    const c = createAssistController({ detect: () => new Promise<Detection[]>(() => {}) });
    const { ctx } = fakeContext({ timeoutMs: 5 });
    c.syncSource(ctx);
    await c.run(ctx);
    expect(c.state()).toMatchObject({ status: 'error', error: 'assist.timeout' });
  });

  it('keeps a suggestion the redact options refuse and says why', async () => {
    const registry = createRegistry([redactPlugin.configure({ enforce: true })]);
    const c = createAssistController({ detect: async () => two });
    const { ctx, dispatch } = fakeContext({ amount: 200 }, { registry });
    c.syncSource(ctx);
    await c.run(ctx);
    const first = keyAt(c.state().items, 0);
    c.accept(first, ctx);
    expect(dispatch).not.toHaveBeenCalled();
    expect(proposed(c.state())).toHaveLength(2);
    expect(c.state().notice).toMatch(/amount must stay within 2\.\.128/);
    // Rejecting clears the notice.
    c.reject(first, ctx);
    expect(c.state().notice).toBeNull();
  });

  it('keeps a suggestion when the dispatch throws OPTION_VIOLATION', async () => {
    const c = createAssistController({ detect: async () => two });
    const { ctx } = fakeContext(
      {},
      {
        dispatch: () => {
          throw new SealpixelError('OPTION_VIOLATION', 'redact.add: mode "blur" is not offered');
        },
      },
    );
    c.syncSource(ctx);
    await c.run(ctx);
    c.accept(keyAt(c.state().items, 0), ctx);
    expect(proposed(c.state())).toHaveLength(2);
    expect(c.state().notice).toMatch(/not offered/);
  });
});

describe('createAssistTool', () => {
  it('runs on selection by default and shows the count as a badge', async () => {
    const tool = createAssistTool({ detect: async () => two });
    const { ctx, session } = fakeContext();
    tool.activate?.(ctx);
    await flush();
    expect(session.setPreviewTransform).toHaveBeenCalled();
    expect(tool.badge?.(ctx)).toBe(2);
  });

  it('with run=load it runs on the source, not on selection; with manual on neither', async () => {
    const detector: Detector = { detect: vi.fn(async () => two) };
    const tool = createAssistTool(detector);
    const load = fakeContext({ run: 'load' }, { sourceId: 'x' });
    tool.onSource?.(load.ctx);
    await flush();
    expect(detector.detect).toHaveBeenCalledTimes(1);
    expect(tool.badge?.(load.ctx)).toBe(2);

    const manual = fakeContext({ run: 'manual' }, { sourceId: 'y' });
    tool.onSource?.(manual.ctx);
    tool.activate?.(manual.ctx);
    await flush();
    expect(detector.detect).toHaveBeenCalledTimes(1);
  });

  it('runs again after it was left in the middle of a detection', async () => {
    const detector: Detector = { detect: vi.fn(async () => two) };
    const tool = createAssistTool(detector);
    const { ctx, session } = fakeContext({}, { slowRender: 20 });
    tool.activate?.(ctx);
    expect(session.renderDetached).toHaveBeenCalledTimes(1);
    tool.deactivate?.(ctx);
    await flush();
    tool.activate?.(ctx);
    expect(session.renderDetached).toHaveBeenCalledTimes(2);
    await new Promise((r) => setTimeout(r, 40));
    expect(detector.detect).toHaveBeenCalledTimes(1);
    expect(tool.badge?.(ctx)).toBe(2);
  });

  it('can run again right after it was left', async () => {
    const detector: Detector = { detect: vi.fn(async () => two) };
    const tool = createAssistTool(detector);
    const { ctx, session } = fakeContext({}, { slowRender: 20 });
    tool.activate?.(ctx);
    tool.deactivate?.(ctx);
    tool.activate?.(ctx);
    expect(session.renderDetached).toHaveBeenCalledTimes(2);
    await new Promise((r) => setTimeout(r, 40));
    expect(tool.badge?.(ctx)).toBe(2);
  });

  it('hides the badge when the option is off', async () => {
    const tool = createAssistTool({ detect: async () => two });
    const { ctx } = fakeContext({ badge: false });
    tool.activate?.(ctx);
    await flush();
    expect(tool.badge?.(ctx)).toBeNull();
  });
});

describe('polygon proposals', () => {
  const triangle: [number, number][] = [
    [0.2, 0.2],
    [0.4, 0.2],
    [0.3, 0.4],
  ];
  const withPolygon: Detection[] = [
    {
      rect: { x: 0.2, y: 0.2, width: 0.2, height: 0.2 },
      score: 0.9,
      label: 'tattoo',
      polygon: triangle,
      reason: 'identifies the defendant',
    },
  ];

  it('keeps a usable polygon and the reason on the suggestion', () => {
    const s = reduce(initialState, { type: 'results', detections: withPolygon });
    expect(s.items[0]).toMatchObject({ polygon: triangle, reason: 'identifies the defendant' });
  });

  it('drops a polygon with a point outside the image or too few points', () => {
    const bad: Detection[] = [
      {
        ...withPolygon[0],
        polygon: [
          [0.2, 0.2],
          [1.2, 0.2],
          [0.3, 0.4],
        ],
      } as Detection,
      {
        ...withPolygon[0],
        polygon: [
          [0.2, 0.2],
          [0.3, 0.4],
        ],
      } as Detection,
    ];
    const s = reduce(initialState, { type: 'results', detections: bad });
    expect(s.items.map((i) => i.polygon)).toEqual([null, null]);
  });

  it('takes the box of the polygon as the rect, whatever rect the detector sent', () => {
    const loose: Detection[] = [
      { ...(withPolygon[0] as Detection), rect: { x: 0, y: 0, width: 0.1, height: 0.1 } },
    ];
    const s = reduce(initialState, { type: 'results', detections: loose });
    const r = s.items[0]?.rect;
    expect(r?.x).toBeCloseTo(0.2, 9);
    expect(r?.y).toBeCloseTo(0.2, 9);
    expect(r?.width).toBeCloseTo(0.2, 9);
    expect(r?.height).toBeCloseTo(0.2, 9);
  });

  it('moves the polygon together with the rect', () => {
    let s = reduce(initialState, { type: 'results', detections: withPolygon });
    const key = keyAt(s.items, 0);
    s = reduce(s, { type: 'move', key, rect: { x: 0.3, y: 0.1, width: 0.2, height: 0.2 } });
    const p = s.items[0]?.polygon ?? [];
    expect(p[0]?.[0]).toBeCloseTo(0.3, 9);
    expect(p[0]?.[1]).toBeCloseTo(0.1, 9);
    expect(p[2]?.[0]).toBeCloseTo(0.4, 9);
    expect(p[2]?.[1]).toBeCloseTo(0.3, 9);
  });

  it('accepts a polygon as a padded path region with no model fields', async () => {
    const c = createAssistController({ detect: async () => withPolygon });
    const { ctx, dispatch } = fakeContext({ padding: 0.1 });
    c.syncSource(ctx);
    await c.run(ctx);
    c.accept(keyAt(c.state().items, 0), ctx);
    const op = dispatch.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(Object.keys(op).sort()).toEqual(['amount', 'id', 'mode', 'region', 'type']);
    const region = op['region'] as { kind: string; points: [number, number][] };
    expect(region.kind).toBe('path');
    // The bounding box grows by the padding on every side: 0.2..0.4 becomes 0.1..0.5.
    const xs = region.points.map((p) => p[0]);
    const ys = region.points.map((p) => p[1]);
    expect(Math.min(...xs)).toBeCloseTo(0.1, 9);
    expect(Math.max(...xs)).toBeCloseTo(0.5, 9);
    expect(Math.min(...ys)).toBeCloseTo(0.1, 9);
    expect(Math.max(...ys)).toBeCloseTo(0.5, 9);
    expect(registryAccepts(op)).toBeNull();
  });

  it('falls back to the rect when the redact options offer no path', async () => {
    const c = createAssistController({ detect: async () => withPolygon });
    const { ctx, dispatch } = fakeContext({}, { redact: { shapes: ['rect'] } });
    c.syncSource(ctx);
    await c.run(ctx);
    c.accept(keyAt(c.state().items, 0), ctx);
    expect(dispatch.mock.calls[0]?.[0]).toMatchObject({ region: { kind: 'rect' } });
  });
});

function registryAccepts(op: Record<string, unknown>): string | null {
  const registry = createRegistry([redactPlugin]);
  return registry.validateOperation(op as never, {} as never, { id: 'img', width: 4, height: 2 });
}
