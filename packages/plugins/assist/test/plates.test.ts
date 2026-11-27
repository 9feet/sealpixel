import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ASSIST_DEFAULT_OPTIONS } from '../src/index.js';
import { decode, PlateEngine, PlateError } from '../src/plates/engine.js';
import { createPlateDetector } from '../src/plates/index.js';
import {
  iou,
  letterboxGeometry,
  letterboxPixels,
  PAD_GREY,
  resizeArea,
  rgbaToNchw,
  unletterbox,
} from '../src/plates/letterbox.js';

describe('letterbox', () => {
  it('scales the longer side to the input and centres the rest', () => {
    const g = letterboxGeometry(2048, 1280, 384);
    expect(g.scaledWidth).toBe(384);
    expect(g.scaledHeight).toBe(240);
    expect(g.padX).toBe(0);
    expect(g.padY).toBe(72);
  });

  it('maps a box in input pixels back to the source, normalised', () => {
    const g = letterboxGeometry(2048, 1280, 384);
    const rect = unletterbox([96, 72 + 60, 192, 72 + 120], g, 2048, 1280);
    expect(rect).toEqual({
      x: expect.closeTo(0.25, 6),
      y: expect.closeTo(0.25, 6),
      width: expect.closeTo(0.25, 6),
      height: expect.closeTo(0.25, 6),
    });
  });

  it('drops a box that collapses', () => {
    const g = letterboxGeometry(100, 100, 100);
    expect(unletterbox([10, 10, 10.05, 30], g, 100, 100)).toBeNull();
  });

  it('converts RGBA to planar RGB floats', () => {
    const rgba = new Uint8ClampedArray([
      255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 0, 0, 0, 255,
    ]);
    const t = rgbaToNchw(rgba, 2);
    expect(Array.from(t.slice(0, 4))).toEqual([1, 0, 0, 0]);
    expect(Array.from(t.slice(4, 8))).toEqual([0, 1, 0, 0]);
    expect(Array.from(t.slice(8, 12))).toEqual([0, 0, 1, 0]);
  });

  it('computes intersection over union', () => {
    const a = { x: 0, y: 0, width: 0.5, height: 0.5 };
    expect(iou(a, a)).toBe(1);
    expect(iou(a, { x: 0.5, y: 0.5, width: 0.5, height: 0.5 })).toBe(0);
    expect(iou(a, { x: 0.25, y: 0, width: 0.5, height: 0.5 })).toBeCloseTo(1 / 3, 6);
  });
});

describe('resizeArea and letterboxPixels', () => {
  const px = (...rgba: number[]) => new Uint8Array(rgba);

  it('averages the area under each destination pixel', () => {
    // 2×2 → 1×1: the mean of four pixels.
    const image = {
      width: 2,
      height: 2,
      data: px(0, 0, 0, 255, 100, 100, 100, 255, 200, 200, 200, 255, 100, 0, 50, 255),
    };
    expect(Array.from(resizeArea(image, 1, 1))).toEqual([100, 75, 88, 255]);
    // 4×1 → 2×1: pairs.
    const row = {
      width: 4,
      height: 1,
      data: px(10, 0, 0, 255, 30, 0, 0, 255, 200, 0, 0, 255, 100, 0, 0, 255),
    };
    expect(Array.from(resizeArea(row, 2, 1))).toEqual([20, 0, 0, 255, 150, 0, 0, 255]);
  });

  it('weights fractional coverage when the ratio is not whole', () => {
    // 3×1 → 2×1: each destination pixel covers 1.5 source pixels.
    const row = { width: 3, height: 1, data: px(0, 0, 0, 255, 90, 0, 0, 255, 180, 0, 0, 255) };
    // (0·1 + 90·0.5) / 1.5 = 30; (90·0.5 + 180·1) / 1.5 = 150
    expect(Array.from(resizeArea(row, 2, 1))).toEqual([30, 0, 0, 255, 150, 0, 0, 255]);
  });

  it('centres the shrunk image on a grey square', () => {
    const image = { width: 4, height: 2, data: new Uint8Array(4 * 2 * 4).fill(255) };
    const g = letterboxGeometry(4, 2, 4);
    expect([g.scaledWidth, g.scaledHeight, g.padX, g.padY]).toEqual([4, 2, 0, 1]);
    const out = letterboxPixels(image, g);
    expect(out).toHaveLength(4 * 4 * 4);
    // Row 0 is padding, rows 1 and 2 are the image, row 3 is padding.
    expect(Array.from(out.subarray(0, 4))).toEqual([PAD_GREY, PAD_GREY, PAD_GREY, 255]);
    expect(Array.from(out.subarray(4 * 4, 4 * 4 + 4))).toEqual([255, 255, 255, 255]);
    expect(Array.from(out.subarray(3 * 4 * 4, 3 * 4 * 4 + 4))).toEqual([
      PAD_GREY,
      PAD_GREY,
      PAD_GREY,
      255,
    ]);
  });

  it('is the same bytes on every call', () => {
    const data = new Uint8Array(64 * 48 * 4);
    for (let i = 0; i < data.length; i++) data[i] = (i * 7919) % 256;
    const image = { width: 64, height: 48, data };
    const g = letterboxGeometry(64, 48, 20);
    const a = letterboxPixels(image, g);
    const b = letterboxPixels(image, g);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  });
});

describe('decode', () => {
  const g = letterboxGeometry(400, 400, 100);

  it('reads seven-column rows with a batch index', () => {
    const data = new Float32Array([0, 10, 20, 30, 40, 0, 0.9, 0, 50, 50, 60, 70, 0, 0.3]);
    const out = decode({ data, dims: [2, 7] }, g, 400, 400);
    expect(out).toHaveLength(2);
    expect(out[0]?.score).toBeCloseTo(0.9, 6);
    expect(out[0]?.rect).toEqual({
      x: 0.1,
      y: 0.2,
      width: expect.closeTo(0.2, 6),
      height: expect.closeTo(0.2, 6),
    });
    expect(out[0]?.label).toBe('plate');
  });

  it('reads six-column rows without a batch index', () => {
    const data = new Float32Array([10, 20, 30, 40, 0, 0.5]);
    expect(decode({ data, dims: [1, 6] }, g, 400, 400)[0]?.score).toBeCloseTo(0.5, 6);
  });

  it('refuses an unknown layout', () => {
    expect(() => decode({ data: new Float32Array(5), dims: [1, 5] }, g, 400, 400)).toThrow(
      PlateError,
    );
  });
});

describe('PlateEngine', () => {
  const modelBytes = new Uint8Array([1, 2, 3, 4]);
  let modelSha256: string;
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    const digest = await webcrypto.subtle.digest('SHA-256', modelBytes);
    modelSha256 = Buffer.from(digest).toString('hex');
    globalThis.fetch = vi.fn(async () => new Response(modelBytes)) as unknown as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  const config = (sha256: string) => ({
    modelUrl: 'https://host.test/model.onnx',
    modelSha256: sha256,
    wasmPaths: 'https://host.test/ort/',
    inputSize: 100,
  });

  it('names a runtime that cannot load', async () => {
    const engine = new PlateEngine(config(modelSha256), async () => {
      throw new Error('Cannot find module onnxruntime-web');
    });
    await expect(engine.init()).rejects.toMatchObject({ name: 'DETECTOR_UNAVAILABLE' });
    // A failed init is not sticky.
    await expect(engine.init()).rejects.toMatchObject({ name: 'DETECTOR_UNAVAILABLE' });
  });

  it('refuses a model whose hash does not match', async () => {
    const engine = new PlateEngine(config('0'.repeat(64)), async () => fakeOrt());
    await expect(engine.init()).rejects.toMatchObject({ name: 'MODEL_MISMATCH' });
  });

  it('names a model that cannot be fetched', async () => {
    globalThis.fetch = vi.fn(
      async () => new Response(null, { status: 404 }),
    ) as unknown as typeof fetch;
    const engine = new PlateEngine(config(modelSha256), async () => fakeOrt());
    await expect(engine.init()).rejects.toMatchObject({ name: 'MODEL_UNAVAILABLE' });
  });

  it('creates the session once and points the runtime at the wasm files', async () => {
    const ort = fakeOrt();
    const engine = new PlateEngine(config(modelSha256), async () => ort);
    await engine.init();
    await engine.init();
    expect(ort.created).toBe(1);
    expect(ort.env.wasm.wasmPaths).toBe('https://host.test/ort/');
    expect(ort.env.wasm.numThreads).toBe(1);
  });

  it('stops waiting for a model fetch that stalls when the signal aborts, then retries', async () => {
    const seen: (AbortSignal | undefined)[] = [];
    globalThis.fetch = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          seen.push(init?.signal ?? undefined);
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        }),
    ) as unknown as typeof fetch;
    const engine = new PlateEngine(config(modelSha256), async () => fakeOrt());
    const image = { width: 4, height: 4, data: new Uint8Array(64) };
    const reason = new Error('timed out');
    const controller = new AbortController();
    setTimeout(() => controller.abort(reason), 5);
    await expect(engine.detect(image, controller.signal)).rejects.toBe(reason);
    // The only caller stopped waiting, so the fetch stops too.
    expect(seen[0]?.aborted).toBe(true);

    globalThis.fetch = vi.fn(async () => new Response(modelBytes)) as unknown as typeof fetch;
    await expect(engine.detect(image, new AbortController().signal)).resolves.toEqual([]);
  });

  it('keeps a shared model load going when the caller that started it stops waiting', async () => {
    let seen: AbortSignal | undefined;
    let finish: (res: Response) => void = () => {};
    globalThis.fetch = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((resolve, reject) => {
          seen = init?.signal ?? undefined;
          finish = resolve;
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        }),
    ) as unknown as typeof fetch;
    const engine = new PlateEngine(config(modelSha256), async () => fakeOrt());
    const image = { width: 4, height: 4, data: new Uint8Array(64) };
    const first = new AbortController();
    const second = new AbortController();
    const a = engine.detect(image, first.signal);
    const b = engine.detect(image, second.signal);
    await vi.waitFor(() => expect(seen).toBeDefined());
    const reason = new Error('first caller left');
    first.abort(reason);
    await expect(a).rejects.toBe(reason);
    expect(seen?.aborted).toBe(false);
    finish(new Response(modelBytes));
    await expect(b).resolves.toEqual([]);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('releases the session on dispose, after a run in progress ends', async () => {
    let endRun: () => void = () => {};
    const ort = fakeOrt(() => new Promise<void>((resolve) => (endRun = resolve)));
    const engine = new PlateEngine(config(modelSha256), async () => ort);
    const image = { width: 4, height: 4, data: new Uint8Array(64) };
    const run = engine.detect(image, new AbortController().signal);
    await vi.waitFor(() => expect(ort.runs).toBe(1));
    engine.dispose();
    expect(ort.released).toBe(0);
    endRun();
    await expect(run).resolves.toEqual([]);
    expect(ort.released).toBe(1);
    await expect(engine.detect(image, new AbortController().signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});

describe('createPlateDetector inline', () => {
  const modelBytes = new Uint8Array([1, 2, 3, 4]);
  const originalFetch = globalThis.fetch;
  let sha256: string;

  beforeEach(async () => {
    sha256 = Buffer.from(await webcrypto.subtle.digest('SHA-256', modelBytes)).toString('hex');
    globalThis.fetch = vi.fn(async () => new Response(modelBytes)) as unknown as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('releases the old session when the options change', async () => {
    const ort = fakeOrt();
    const detector = createPlateDetector({ loader: async () => ort });
    const image = { width: 4, height: 4, data: new Uint8Array(64) };
    const options = (wasmPaths: string) => ({
      ...ASSIST_DEFAULT_OPTIONS,
      model: { url: 'https://host.test/model.onnx', sha256 },
      wasmPaths,
    });
    const signal = new AbortController().signal;
    await detector.detect(image, { signal, options: options('https://host.test/a/') });
    expect(ort.released).toBe(0);
    await detector.detect(image, { signal, options: options('https://host.test/b/') });
    expect(ort.created).toBe(2);
    await vi.waitFor(() => expect(ort.released).toBe(1));
  });
});

describe('createPlateDetector in a worker', () => {
  const options = {
    ...ASSIST_DEFAULT_OPTIONS,
    model: { url: 'https://host.test/model.onnx', sha256: 'ab'.repeat(32) },
    wasmPaths: 'https://host.test/ort/',
  };
  const image = { width: 4, height: 4, data: new Uint8Array(64) };
  const originalWorker = (globalThis as { Worker?: unknown }).Worker;
  /** How each new fake worker answers an init: ok, an error, or never. */
  let initReplies: ('ok' | 'fail' | 'hang')[];
  let workers: FakeWorker[];

  class FakeWorker {
    terminated = false;
    /** After an `error` event the fake answers nothing, as a crashed worker. */
    broken = false;
    private readonly listeners: ((e: { data: unknown }) => void)[] = [];
    private readonly errorListeners: ((e: { message: string }) => void)[] = [];
    private readonly initReply: 'ok' | 'fail' | 'hang';
    constructor() {
      this.initReply = initReplies.shift() ?? 'ok';
      workers.push(this);
    }
    addEventListener(type: string, fn: (e: never) => void) {
      if (type === 'message') this.listeners.push(fn as (e: { data: unknown }) => void);
      if (type === 'error') this.errorListeners.push(fn as (e: { message: string }) => void);
    }
    fail(message: string) {
      this.broken = true;
      for (const fn of this.errorListeners) fn({ message });
    }
    postMessage(req: { id: number; type: string }) {
      const reply = (data: unknown) =>
        queueMicrotask(() => {
          if (!this.terminated && !this.broken) for (const fn of this.listeners) fn({ data });
        });
      if (req.type === 'detect') return reply({ id: req.id, ok: true, result: [] });
      if (this.initReply === 'ok') reply({ id: req.id, ok: true, result: null });
      else if (this.initReply === 'fail')
        reply({ id: req.id, ok: false, error: { name: 'MODEL_UNAVAILABLE', message: 'offline' } });
    }
    terminate() {
      this.terminated = true;
    }
  }

  beforeEach(() => {
    initReplies = [];
    workers = [];
    (globalThis as { Worker?: unknown }).Worker = FakeWorker;
  });
  afterEach(() => {
    (globalThis as { Worker?: unknown }).Worker = originalWorker;
  });

  it('retries the model load after a failed one', async () => {
    initReplies = ['fail', 'ok'];
    const detector = createPlateDetector();
    const ctx = () => ({ signal: new AbortController().signal, options });
    await expect(detector.detect(image, ctx())).rejects.toMatchObject({
      name: 'MODEL_UNAVAILABLE',
    });
    await expect(detector.detect(image, ctx())).resolves.toEqual([]);
    expect(workers).toHaveLength(2);
    expect(workers[0]?.terminated).toBe(true);
  });

  it('stops waiting for a model load that hangs when the signal aborts, then retries', async () => {
    initReplies = ['hang', 'ok'];
    const detector = createPlateDetector();
    const controller = new AbortController();
    const reason = new Error('timed out');
    setTimeout(() => controller.abort(reason), 5);
    await expect(detector.detect(image, { signal: controller.signal, options })).rejects.toBe(
      reason,
    );
    await expect(
      detector.detect(image, { signal: new AbortController().signal, options }),
    ).resolves.toEqual([]);
    expect(workers).toHaveLength(2);
    expect(workers[0]?.terminated).toBe(true);
  });

  it('rejects a waiting detection when new options replace its worker', async () => {
    initReplies = ['hang', 'ok'];
    const detector = createPlateDetector();
    // The signal never aborts: only the replacement can end this wait.
    const waiting = detector.detect(image, { signal: new AbortController().signal, options });
    const other = { ...options, wasmPaths: 'https://host.test/other/' };
    await expect(
      detector.detect(image, { signal: new AbortController().signal, options: other }),
    ).resolves.toEqual([]);
    await expect(within(waiting, 100)).rejects.toMatchObject({ name: 'AbortError' });
    expect(workers[0]?.terminated).toBe(true);
  });

  it('replaces a worker that raised an error', async () => {
    const detector = createPlateDetector();
    const ctx = () => ({ signal: new AbortController().signal, options });
    await expect(detector.detect(image, ctx())).resolves.toEqual([]);
    workers[0]?.fail('worker crashed');
    await expect(within(detector.detect(image, ctx()), 100)).resolves.toEqual([]);
    expect(workers).toHaveLength(2);
    expect(workers[0]?.terminated).toBe(true);
  });
});

/** Settles as `promise` does, or rejects when it is still pending after `ms`. */
function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_resolve, reject) =>
      setTimeout(() => reject(new Error(`still pending after ${ms} ms`)), ms),
    ),
  ]);
}

/** Just enough of onnxruntime-web to exercise init; `untilRun` holds each run open. */
function fakeOrt(untilRun: () => Promise<void> = async () => {}) {
  const ort = {
    created: 0,
    runs: 0,
    released: 0,
    env: { wasm: { wasmPaths: '', numThreads: 0 } },
    Tensor: class {
      constructor(
        public type: string,
        public data: Float32Array,
        public dims: number[],
      ) {}
    },
    InferenceSession: {
      create: async () => {
        ort.created++;
        return {
          inputNames: ['images'],
          outputNames: ['output0'],
          run: async () => {
            ort.runs++;
            await untilRun();
            return { output0: { data: new Float32Array(0), dims: [0, 7] } };
          },
          release: async () => {
            ort.released++;
          },
        };
      },
    },
  };
  return ort;
}
