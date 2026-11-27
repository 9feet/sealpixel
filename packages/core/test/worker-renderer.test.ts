import { describe, expect, it } from 'vitest';
import { WorkerRenderer } from '../src/worker-renderer.js';

/** A worker that never answers. Tests fire its events by hand. */
class SilentWorker extends EventTarget {
  posted: unknown[] = [];
  terminated = false;
  postMessage(message: unknown): void {
    this.posted.push(message);
  }
  terminate(): void {
    this.terminated = true;
  }
}

function make() {
  const worker = new SilentWorker();
  const renderer = new WorkerRenderer(worker as unknown as Worker);
  return { worker, renderer };
}

describe('WorkerRenderer', () => {
  for (const type of ['error', 'messageerror']) {
    it(`rejects pending calls on a worker ${type} event`, async () => {
      const { worker, renderer } = make();
      const init = renderer.init();
      const load = renderer.load(new Uint8Array([1, 2, 3]), 'a');
      worker.dispatchEvent(new Event(type));
      await expect(init).rejects.toMatchObject({ name: 'KERNEL_FAILED' });
      await expect(load).rejects.toMatchObject({ name: 'KERNEL_FAILED' });
    });
  }

  it('fails later calls at once after a worker error', async () => {
    const { worker, renderer } = make();
    worker.dispatchEvent(new Event('error'));
    const sent = worker.posted.length;
    await expect(renderer.init()).rejects.toMatchObject({ name: 'KERNEL_FAILED' });
    await expect(
      renderer.render({
        log: { version: 1, source: { id: 'a', width: 1, height: 1 }, plugins: {}, ops: [] },
        target: 'workingCopy',
      }),
    ).rejects.toMatchObject({ name: 'KERNEL_FAILED' });
    expect(worker.posted.length).toBe(sent);
  });

  it('fails calls at once after dispose', async () => {
    const { worker, renderer } = make();
    const pending = renderer.init();
    renderer.dispose();
    await expect(pending).rejects.toMatchObject({ name: 'ABORTED' });
    await expect(renderer.init()).rejects.toMatchObject({ name: 'ABORTED' });
    expect(worker.terminated).toBe(true);
    expect(worker.posted.length).toBe(1);
  });
});
