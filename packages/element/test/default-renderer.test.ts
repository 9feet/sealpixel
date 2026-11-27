import { InlineRenderer } from '@sealpixel/core';
import {
  allPlugins,
  assistPlugin,
  defaultPlugins,
  filterPlugin,
  stickerPlugin,
} from '@sealpixel/plugins';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FallbackRenderer } from '../src/fallback-renderer.js';
import { createDefaultRenderer } from '../src/index.js';

class FakeWorker extends EventTarget {
  static started = 0;
  constructor(
    readonly url: URL,
    readonly options: WorkerOptions,
  ) {
    super();
    FakeWorker.started++;
  }
  postMessage(): void {}
  terminate(): void {}
}

const realWorker = globalThis.Worker;

beforeEach(() => {
  FakeWorker.started = 0;
  globalThis.Worker = FakeWorker as unknown as typeof Worker;
});

afterEach(() => {
  globalThis.Worker = realWorker;
  vi.restoreAllMocks();
});

describe('createDefaultRenderer', () => {
  it('starts the bundled worker for the default plugins', () => {
    const renderer = createDefaultRenderer();
    expect(renderer).toBeInstanceOf(FallbackRenderer);
    expect(FakeWorker.started).toBe(1);
    renderer.dispose();
  });

  it('starts the bundled worker when only options or plugins without operations differ', () => {
    const configured = defaultPlugins.map((p) =>
      p.id === filterPlugin.id ? filterPlugin.configure({ presets: ['sepia'] }) : p,
    );
    for (const plugins of [configured, [...defaultPlugins, assistPlugin]]) {
      const renderer = createDefaultRenderer(plugins);
      expect(renderer).toBeInstanceOf(FallbackRenderer);
      renderer.dispose();
    }
    expect(FakeWorker.started).toBe(2);
  });

  it('renders inline for a plugin list the bundled worker does not know', () => {
    for (const plugins of [
      allPlugins,
      [...defaultPlugins, stickerPlugin],
      defaultPlugins.slice(1),
    ]) {
      expect(createDefaultRenderer(plugins)).toBeInstanceOf(InlineRenderer);
    }
    expect(FakeWorker.started).toBe(0);
  });

  it('renders inline without a Worker global', () => {
    globalThis.Worker = undefined as unknown as typeof Worker;
    expect(createDefaultRenderer()).toBeInstanceOf(InlineRenderer);
  });

  it('warns and renders inline when the Worker constructor throws', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    globalThis.Worker = class {
      constructor() {
        throw new SyntaxError('bad worker URL');
      }
    } as unknown as typeof Worker;

    expect(createDefaultRenderer()).toBeInstanceOf(InlineRenderer);
    expect(warn).toHaveBeenCalledWith(
      '[sealpixel] the render worker did not start: bad worker URL; rendering inline',
    );
  });
});
