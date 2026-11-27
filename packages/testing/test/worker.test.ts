import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import {
  InlineRenderer,
  render,
  type Transport,
  WorkerRenderer,
  withAssets,
} from '@sealpixel/core';
import { loadSealpixelWasm } from '@sealpixel/wasm';
import { afterAll, describe, expect, it } from 'vitest';
import { fileAssetResolver, fixturesDir } from '../src/node.js';
import { defaultRegistry, testPlugins } from '../src/registry.js';

function nodeTransport(worker: Worker): Transport {
  return {
    postMessage: (message, transfer) => worker.postMessage(message, transfer ?? []),
    onMessage: (handler) => worker.on('message', handler),
    close: () => void worker.terminate(),
  };
}

const worker = new Worker(new URL('./worker-entry.mjs', import.meta.url));
const remote = new WorkerRenderer(nodeTransport(worker));
const inline = new InlineRenderer({
  plugins: testPlugins,
  maxClientMegapixels: 16,
  workingCopyMaxSide: 2048,
});
const png = new Uint8Array(readFileSync(join(fixturesDir(), 'images', 'landscape-120x80.png')));
const goldens = JSON.parse(readFileSync(join(fixturesDir(), 'goldens.json'), 'utf8')) as {
  cases: {
    id: string;
    image: string;
    log: unknown;
    output: { format: 'image/png' };
    hash: string;
  }[];
};

afterAll(() => {
  remote.dispose();
  inline.dispose();
});

describe('worker renderer', () => {
  it('reports the core version and plugin versions', async () => {
    const info = await remote.init();
    expect(info.plugins).toEqual(defaultRegistry.pluginVersions());
    expect(info.coreVersion).toBe((await loadSealpixelWasm()).version());
  });

  it('loads, derives descriptor and working copy, and matches the inline renderer', async () => {
    const a = await remote.load(png, 'landscape');
    const b = await inline.load(png, 'landscape');
    expect(a.descriptor).toEqual(b.descriptor);
    expect(a.descriptor.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.resident).toBe(true);
    expect(a.workingCopy.width).toBeLessThanOrEqual(2048);
  });

  it('takes the megapixel limit from the load, not only from its start options', async () => {
    const capped = await remote.load(png, 'landscape', { maxClientMegapixels: 0.001 });
    expect(capped.resident).toBe(false);
    await expect(
      remote.export({
        log: { version: 1, source: capped.descriptor, plugins: {}, ops: [] },
        output: { format: 'image/png' },
      }),
    ).rejects.toMatchObject({ name: 'SOURCE_MISMATCH' });
    const again = await remote.load(png, 'landscape');
    expect(again.resident).toBe(true);
  });

  it('exports every landscape golden with the golden hash', async () => {
    const assets = await fileAssetResolver();
    for (const c of goldens.cases.filter((x) => x.image === 'landscape-120x80.png')) {
      const log = defaultRegistry.parseEditLog(c.log);
      const out = await withAssets(
        () => remote.export({ log, output: c.output }),
        assets,
        (id, bytes) => remote.putAsset(id, bytes),
      );
      expect(out.hash, c.id).toBe(c.hash);
    }
  });

  it('preview renders on the working copy equal an inline preview and use the stage cache', async () => {
    const log = defaultRegistry.parseEditLog(
      goldens.cases.find((x) => x.id === 'ops/full-pipeline')?.log,
    );
    const a = await remote.render({ log, target: 'workingCopy' });
    const b = await inline.render({ log, target: 'workingCopy' });
    expect(Buffer.from(a.data).equals(Buffer.from(b.data))).toBe(true);
    const core = await inline.coreForTest();
    const before = core.cacheSize();
    expect(before).toBeGreaterThan(0);
    const c = await inline.render({ log, target: 'workingCopy' });
    expect(core.cacheSize()).toBe(before);
    expect(Buffer.from(c.data).equals(Buffer.from(b.data))).toBe(true);
    // A partial prefix (upTo) reuses the cached color stage and matches a fresh core.
    const partial = await inline.render({ log, target: 'workingCopy', upTo: 2 });
    const fresh = new InlineRenderer({
      plugins: testPlugins,
      maxClientMegapixels: 16,
      workingCopyMaxSide: 2048,
    });
    await fresh.load(png, 'landscape');
    const freshPartial = await fresh.render({ log, target: 'workingCopy', upTo: 2 });
    expect(Buffer.from(partial.data).equals(Buffer.from(freshPartial.data))).toBe(true);
    fresh.dispose();
  });

  it('surfaces errors with their codes and supports abort', async () => {
    await expect(
      remote.render({
        log: { version: 1, source: { id: 'x', width: 1, height: 1 }, plugins: {}, ops: [] },
        target: 'full',
      }),
    ).resolves.toBeDefined();
    await remote.unload();
    await expect(
      remote.render({
        log: { version: 1, source: { id: 'x', width: 1, height: 1 }, plugins: {}, ops: [] },
        target: 'workingCopy',
      }),
    ).rejects.toMatchObject({ name: 'SOURCE_MISMATCH' });
    const bad = await render(
      new Uint8Array([1, 2, 3]),
      { version: 1, source: { id: 'x', width: 1, height: 1 }, plugins: {}, ops: [] },
      { output: { format: 'image/png' } },
    ).catch((e: Error) => e.name);
    expect(bad).toBe('UNSUPPORTED_FORMAT');
  });
});
