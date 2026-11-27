import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EditLog } from '@sealpixel/core';
import { defaultPlugins, stickerPlugin } from '@sealpixel/plugins';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createRenderer } from '../src/index.js';

// Records the core calls the renderer makes: the loader hands the renderer a
// core whose decode, renderRgba and encode also write to `events`.
const events = vi.hoisted(() => [] as string[]);
vi.mock('@sealpixel/wasm', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@sealpixel/wasm')>();
  return {
    ...actual,
    async loadSealpixelWasm(options?: Parameters<typeof actual.loadSealpixelWasm>[0]) {
      const core = await actual.loadSealpixelWasm(options);
      return {
        ...core,
        decode: (bytes: Uint8Array) => {
          events.push('decode');
          return core.decode(bytes);
        },
        renderRgba: (...args: Parameters<typeof core.renderRgba>) => {
          events.push('renderRgba');
          return core.renderRgba(...args);
        },
        encode: (...args: Parameters<typeof core.encode>) => {
          events.push('encode');
          return core.encode(...args);
        },
      };
    },
  };
});

const fixtures = join(import.meta.dirname, '..', '..', '..', 'fixtures');
const read = (...path: string[]) => new Uint8Array(readFileSync(join(fixtures, ...path)));
const png = read('images', 'landscape-120x80.png');
const checker = read('images', 'rgba-checker-32x32.png');
const gradient = read('images', 'rgb-gradient-64x48.png');
// The sha256 the editor records for an uploaded checker.
const checkerHash = createHash('sha256').update(checker).digest('hex');
const stickers = createRenderer({ plugins: [...defaultPlugins, stickerPlugin] });

/** A log with `count` uploaded stickers, each under its own id, declared in log.assets. */
function uploads(count: number, hash: string): EditLog {
  const ids = Array.from({ length: count }, (_, i) => `asset.upload${i}`);
  return {
    version: 1,
    source: { id: 'landscape', width: 120, height: 80 },
    plugins: { sticker: 1 },
    assets: ids.map((id) => ({ id, hash })),
    ops: ids.map((asset, i) => ({
      type: 'sticker.add',
      id: `s${i}`,
      asset,
      rect: { x: (i % 6) * 0.15, y: Math.floor(i / 6) * 0.3, width: 0.1, height: 0.2 },
    })),
  } as unknown as EditLog;
}

beforeEach(() => {
  events.length = 0;
});

describe('the passed assets reach the core before the render', () => {
  it('renders 17 uploaded stickers in one pipeline run', async () => {
    const log = uploads(17, checkerHash);
    const assets = log.assets?.map((a) => ({ id: a.id, bytes: checker })) ?? [];
    const result = await stickers.render({ original: png, editLog: log, assets });
    expect(result).toMatchObject({ width: 120, height: 80 });
    // Every sticker sits in one core stage: one pass means one renderRgba.
    expect(events.filter((e) => e === 'renderRgba')).toHaveLength(1);
  });

  it('still throws MISSING_ASSET with the id when one of them is not passed', async () => {
    const log = uploads(17, checkerHash);
    const assets = (log.assets ?? [])
      .filter((a) => a.id !== 'asset.upload9')
      .map((a) => ({ id: a.id, bytes: checker }));
    await expect(stickers.render({ original: png, editLog: log, assets })).rejects.toMatchObject({
      name: 'MISSING_ASSET',
      details: { assetId: 'asset.upload9' },
    });
  });

  it('still throws SOURCE_MISMATCH with the id for bytes of another hash', async () => {
    const log = uploads(3, checkerHash);
    const assets = (log.assets ?? []).map((a) => ({
      id: a.id,
      bytes: a.id === 'asset.upload1' ? gradient : checker,
    }));
    await expect(stickers.render({ original: png, editLog: log, assets })).rejects.toMatchObject({
      name: 'SOURCE_MISMATCH',
      details: { assetId: 'asset.upload1' },
    });
  });
});

describe('one render at a time holds a decoded image', () => {
  it('decodes a queued render only after the render before it has encoded', async () => {
    const log = uploads(1, checkerHash);
    const assets = [{ id: 'asset.upload0', bytes: checker }];
    await stickers.render({ original: png, editLog: log, assets }); // loads the core
    events.length = 0;
    await Promise.all([
      stickers.render({ original: png, editLog: log, assets }),
      stickers.render({ original: png, editLog: log, assets }),
      stickers.render({ original: png, editLog: log, assets }),
    ]);
    const order = events.filter((e) => e === 'decode' || e === 'encode');
    expect(order).toEqual(['decode', 'encode', 'decode', 'encode', 'decode', 'encode']);
  });

  it('decodes nothing for a render that is aborted while it waits', async () => {
    const log = uploads(1, checkerHash);
    const assets = [{ id: 'asset.upload0', bytes: checker }];
    await stickers.render({ original: png, editLog: log, assets });
    events.length = 0;
    const controller = new AbortController();
    const first = stickers.render({ original: png, editLog: log, assets });
    const second = stickers.render({
      original: png,
      editLog: log,
      assets,
      signal: controller.signal,
    });
    controller.abort();
    await first;
    await expect(second).rejects.toMatchObject({ name: 'ABORTED' });
    expect(events.filter((e) => e === 'decode')).toHaveLength(1);
  });
});

describe('maxQueuedRenders', () => {
  const log = uploads(1, checkerHash);
  const assets = [{ id: 'asset.upload0', bytes: checker }];

  it('rejects a render at once with BUSY when the queue is full', async () => {
    const limited = createRenderer({
      plugins: [...defaultPlugins, stickerPlugin],
      limits: { maxQueuedRenders: 1 },
    });
    await limited.render({ original: png, editLog: log, assets }); // loads the core
    events.length = 0;
    // All three reach the queue in one microtask turn, before the first one
    // runs: the first runs, the second waits, the third finds one waiting.
    const results = await Promise.allSettled([
      limited.render({ original: png, editLog: log, assets }),
      limited.render({ original: png, editLog: log, assets }),
      limited.render({ original: png, editLog: log, assets }),
    ]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled', 'rejected']);
    expect((results[2] as PromiseRejectedResult).reason).toMatchObject({
      name: 'BUSY',
      message: 'the render queue is full: maxQueuedRenders is 1; retry later',
    });
    // The rejected render decoded nothing.
    expect(events.filter((e) => e === 'decode')).toHaveLength(2);
    // The queue empties again: a later render runs.
    await expect(limited.render({ original: png, editLog: log, assets })).resolves.toMatchObject({
      width: 120,
    });
  });

  it('lets no render wait with 0', async () => {
    const limited = createRenderer({
      plugins: [...defaultPlugins, stickerPlugin],
      limits: { maxQueuedRenders: 0 },
    });
    await limited.render({ original: png, editLog: log, assets });
    const results = await Promise.allSettled([
      limited.render({ original: png, editLog: log, assets }),
      limited.render({ original: png, editLog: log, assets }),
    ]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
  });

  it('has no limit by default', async () => {
    await stickers.render({ original: png, editLog: log, assets });
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => stickers.render({ original: png, editLog: log, assets })),
    );
    expect(results.every((r) => r.status === 'fulfilled')).toBe(true);
  });
});
