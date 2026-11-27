import type { Renderer } from '@sealpixel/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FallbackRenderer } from '../src/fallback-renderer.js';

interface Request {
  id: number;
  type: string;
}

/** A Web `Worker` stand-in that records requests and answers on demand. */
class FakeWorker extends EventTarget {
  readonly requests: Request[] = [];
  terminated = false;

  postMessage(message: unknown): void {
    this.requests.push(message as Request);
  }
  terminate(): void {
    this.terminated = true;
  }
  /** Answers the request at `index` with `result`. */
  answer(index: number, result: unknown): void {
    const id = this.requests[index]?.id;
    this.dispatchEvent(new MessageEvent('message', { data: { id, ok: true, result } }));
  }
  fail(message = 'boom'): void {
    this.dispatchEvent(new ErrorEvent('error', { message }));
  }
}

/** An inline renderer stand-in: every method records its name and resolves with it. */
function fakeInline(): Renderer & { calls: string[]; disposed: boolean } {
  const calls: string[] = [];
  const answer = (name: string) => async () => {
    calls.push(name);
    return `inline:${name}` as never;
  };
  const renderer = {
    calls,
    disposed: false,
    init: answer('init'),
    load: answer('load'),
    loadWorkingCopy: answer('loadWorkingCopy'),
    loadWorkingCopyEncoded: answer('loadWorkingCopyEncoded'),
    render: answer('render'),
    export: answer('export'),
    geometry: answer('geometry'),
    unload: answer('unload'),
    putAsset: answer('putAsset'),
    dispose() {
      renderer.disposed = true;
    },
  };
  return renderer;
}

const bytes = new Uint8Array([1, 2, 3]);

/** Settles to 'pending' if `promise` has not settled after a macrotask. */
async function state(promise: Promise<unknown>): Promise<string> {
  const timeout = new Promise((resolve) => setTimeout(() => resolve('pending'), 0));
  return Promise.race([
    promise.then(
      () => 'resolved',
      () => 'rejected',
    ),
    timeout,
  ]) as Promise<string>;
}

let warn: ReturnType<typeof vi.spyOn>;

afterEach(() => {
  warn?.mockRestore();
});

function quiet() {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
}

describe('FallbackRenderer', () => {
  it('answers from the worker while the worker works', async () => {
    const worker = new FakeWorker();
    const inline = fakeInline();
    const fallback = vi.fn(() => inline);
    const renderer = new FallbackRenderer(worker as unknown as Worker, fallback);

    const init = renderer.init();
    expect(worker.requests.map((r) => r.type)).toEqual(['init']);
    worker.answer(0, { coreVersion: 'x', plugins: {} });

    await expect(init).resolves.toEqual({ coreVersion: 'x', plugins: {} });
    expect(fallback).not.toHaveBeenCalled();
  });

  it('replays the pending calls inline, in order, when the worker fails before its first answer', async () => {
    quiet();
    const worker = new FakeWorker();
    const inline = fakeInline();
    const renderer = new FallbackRenderer(worker as unknown as Worker, () => inline);

    const init = renderer.init();
    const load = renderer.load(bytes, 'src');
    worker.fail('404');

    await expect(init).resolves.toBe('inline:init');
    await expect(load).resolves.toBe('inline:load');
    expect(inline.calls).toEqual(['init', 'load']);
    expect(worker.terminated).toBe(true);
    expect(warn).toHaveBeenCalledWith(
      '[sealpixel] the render worker did not start: 404; rendering inline',
    );

    // Later calls go to the inline renderer too.
    await expect(renderer.geometry({ log: {} as never, target: 'full' })).resolves.toBe(
      'inline:geometry',
    );
  });

  it('ignores a late answer from the worker after the inline renderer took over', async () => {
    quiet();
    const worker = new FakeWorker();
    let release: (value: unknown) => void = () => {};
    const inline = fakeInline();
    inline.init = () => new Promise((resolve) => (release = resolve)) as never;
    const renderer = new FallbackRenderer(worker as unknown as Worker, () => inline);

    const init = renderer.init();
    worker.fail();
    worker.answer(0, { coreVersion: 'from-worker', plugins: {} });
    expect(await state(init)).toBe('pending');

    release('inline:init');
    await expect(init).resolves.toBe('inline:init');
  });

  it('rejects the pending calls when the worker fails after its first answer', async () => {
    const worker = new FakeWorker();
    const fallback = vi.fn(fakeInline);
    const renderer = new FallbackRenderer(worker as unknown as Worker, fallback);

    const init = renderer.init();
    worker.answer(0, { coreVersion: 'x', plugins: {} });
    await init;

    const load = renderer.load(bytes, 'src');
    worker.fail('crashed');

    await expect(load).rejects.toMatchObject({
      name: 'KERNEL_FAILED',
      message: expect.stringContaining('crashed'),
    });
    expect(fallback).not.toHaveBeenCalled();
  });

  it('fails later calls at once when the worker failed after its first answer', async () => {
    const worker = new FakeWorker();
    const renderer = new FallbackRenderer(worker as unknown as Worker, fakeInline);

    const init = renderer.init();
    worker.answer(0, { coreVersion: 'x', plugins: {} });
    await init;
    worker.fail('crashed');

    // The worker does not answer any more. A call must not wait for it.
    const render = renderer.render({ log: {} as never, target: 'workingCopy' } as never);
    expect(await state(render)).toBe('rejected');
    await expect(render).rejects.toMatchObject({ name: 'KERNEL_FAILED' });
    expect(worker.terminated).toBe(true);
  });

  it('rejects every call with the fallback error when the inline renderer does not start', async () => {
    quiet();
    const worker = new FakeWorker();
    const broken = new Error('no wasm');
    const renderer = new FallbackRenderer(worker as unknown as Worker, () => {
      throw broken;
    });

    const init = renderer.init();
    worker.fail();

    await expect(init).rejects.toBe(broken);
    await expect(renderer.unload()).rejects.toBe(broken);
    expect(worker.terminated).toBe(true);
  });

  it('rejects the pending calls and stops listening on dispose', async () => {
    const worker = new FakeWorker();
    const fallback = vi.fn(fakeInline);
    const renderer = new FallbackRenderer(worker as unknown as Worker, fallback);

    const init = renderer.init();
    renderer.dispose();

    await expect(init).rejects.toMatchObject({ name: 'ABORTED' });
    expect(worker.terminated).toBe(true);
    worker.fail();
    expect(fallback).not.toHaveBeenCalled();
  });

  it('disposes the inline renderer after a fallback', async () => {
    quiet();
    const worker = new FakeWorker();
    const inline = fakeInline();
    const renderer = new FallbackRenderer(worker as unknown as Worker, () => inline);

    worker.fail();
    renderer.dispose();
    expect(inline.disposed).toBe(true);
  });
});
