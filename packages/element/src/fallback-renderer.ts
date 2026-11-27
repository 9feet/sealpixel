import { type Renderer, SealpixelError, WorkerRenderer } from '@sealpixel/core';

interface Call {
  run: (renderer: Renderer) => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
}

/**
 * The bundled worker, with the inline renderer as the fallback when the worker
 * never starts.
 *
 * `new Worker()` throws only for a URL it cannot parse. A worker script that
 * does not load (a 404, a Content Security Policy, an import that fails inside
 * it) reports through an `error` event, and a `WorkerRenderer` alone would
 * wait for its answers forever.
 *
 * Until the worker has answered once, it holds no state, so a failure moves
 * every pending call to the inline renderer in the order the calls were made.
 * After that, the worker holds the loaded image and the inline renderer does
 * not, so a failure rejects the pending calls instead, and every later call
 * fails with the same error.
 */
export class FallbackRenderer implements Renderer {
  private current: Renderer;
  private readonly pending = new Set<Call>();
  private answered = false;
  private fellBack = false;
  /**
   * Set when the worker failed after its first answer, or when the fallback
   * could not start either; every call fails with it.
   */
  private broken: unknown = null;

  constructor(
    private readonly worker: Worker,
    private readonly fallback: () => Renderer,
  ) {
    // These listeners must run before the ones of `WorkerRenderer`, which
    // rejects its pending calls on the same events. The browser settles those
    // rejections between two listeners. If the `WorkerRenderer` came first,
    // the calls would fail before this class could move them to the fallback.
    worker.addEventListener('error', this.onWorkerError);
    worker.addEventListener('messageerror', this.onWorkerError);
    this.current = new WorkerRenderer(worker);
  }

  init() {
    return this.call((r) => r.init());
  }
  load(...args: Parameters<Renderer['load']>) {
    return this.call((r) => r.load(...args));
  }
  loadWorkingCopy(...args: Parameters<Renderer['loadWorkingCopy']>) {
    return this.call((r) => r.loadWorkingCopy(...args));
  }
  loadWorkingCopyEncoded(...args: Parameters<Renderer['loadWorkingCopyEncoded']>) {
    return this.call((r) => r.loadWorkingCopyEncoded(...args));
  }
  render(...args: Parameters<Renderer['render']>) {
    return this.call((r) => r.render(...args));
  }
  export(...args: Parameters<Renderer['export']>) {
    return this.call((r) => r.export(...args));
  }
  geometry(...args: Parameters<Renderer['geometry']>) {
    return this.call((r) => r.geometry(...args));
  }
  unload() {
    return this.call((r) => r.unload());
  }
  putAsset(...args: Parameters<Renderer['putAsset']>) {
    return this.call((r) => r.putAsset(...args));
  }
  dispose() {
    this.detach();
    this.current.dispose();
    for (const call of this.pending)
      call.reject(new SealpixelError('ABORTED', 'renderer disposed'));
    this.pending.clear();
  }

  private call<T>(run: (renderer: Renderer) => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (this.broken !== null) {
        reject(this.broken);
        return;
      }
      const call: Call = { run, resolve: resolve as (value: unknown) => void, reject };
      this.pending.add(call);
      this.start(call);
    });
  }

  private start(call: Call): void {
    const renderer = this.current;
    call.run(renderer).then(
      (value) => {
        // A late answer from a renderer that has been replaced is not this call's answer.
        if (renderer !== this.current || !this.pending.has(call)) return;
        if (!this.fellBack) this.answered = true;
        this.pending.delete(call);
        call.resolve(value);
      },
      (error) => {
        if (renderer !== this.current || !this.pending.has(call)) return;
        if (!this.fellBack) this.answered = true;
        this.pending.delete(call);
        call.reject(error);
      },
    );
  }

  private onWorkerError = (event: Event) => {
    const reason = event instanceof ErrorEvent && event.message ? `: ${event.message}` : '';
    const failed = this.current;
    if (this.answered) {
      // The worker has the loaded image. Nothing else has it, so the calls
      // waiting on the worker fail, and the session reports the error. The
      // worker may never answer again, so later calls fail at once too.
      const error = new SealpixelError('KERNEL_FAILED', `the render worker failed${reason}`);
      this.broken = error;
      this.detach();
      for (const call of this.pending) call.reject(error);
      this.pending.clear();
      failed.dispose();
      return;
    }
    // The worker never started: nothing is lost by starting over inline.
    console.warn(`[sealpixel] the render worker did not start${reason}; rendering inline`);
    this.detach();
    this.fellBack = true;
    try {
      this.current = this.fallback();
    } catch (error) {
      this.broken = error;
      for (const call of this.pending) call.reject(error);
      this.pending.clear();
      return;
    } finally {
      failed.dispose();
    }
    for (const call of this.pending) this.start(call);
  };

  private detach(): void {
    this.worker.removeEventListener('error', this.onWorkerError);
    this.worker.removeEventListener('messageerror', this.onWorkerError);
  }
}
