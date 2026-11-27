import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EditLog } from '@sealpixel/core';
import { defaultPlugins, stickerPlugin } from '@sealpixel/plugins';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRenderer } from '../src/index.js';

// Every read through node:fs/promises in the renderer's module graph is
// recorded. The core binary comes in as bytes, so nothing else needs a read.
const reads = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  const record =
    (name: string, fn: (...args: never[]) => unknown) =>
    (...args: never[]) => {
      reads.calls.push(`${name} ${String(args[0])}`);
      return fn(...args);
    };
  return {
    ...actual,
    default: actual,
    readFile: record('readFile', actual.readFile as never),
    open: record('open', actual.open as never),
  };
});

const fixtures = join(import.meta.dirname, '..', '..', '..', 'fixtures');
const goldens = JSON.parse(readFileSync(join(fixtures, 'goldens.json'), 'utf8')) as {
  cases: { id: string; image: string; log: EditLog; hash: string }[];
};
const golden = (id: string) => {
  const c = goldens.cases.find((x) => x.id === id);
  if (!c) throw new Error(`no golden ${id}`);
  return { ...c, original: new Uint8Array(readFileSync(join(fixtures, 'images', c.image))) };
};
const wasmBytes = new Uint8Array(
  readFileSync(
    join(import.meta.dirname, '..', '..', 'wasm', 'dist', 'generated', 'sealpixel_core_bg.wasm'),
  ),
);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a render does no I/O', () => {
  it('calls no fetch and reads no file, also when an asset has a url or is missing', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    reads.calls.length = 0;
    const renderer = createRenderer({
      plugins: [...defaultPlugins, stickerPlugin],
      wasm: { module: wasmBytes },
    });
    const text = golden('ops/annotate-text-roboto');
    const sticker = golden('ops/sticker-add-update');

    // The annotate font is declared with a url, and nothing is passed for it.
    await expect(
      renderer.render({ original: text.original, editLog: text.log }),
    ).rejects.toMatchObject({
      name: 'MISSING_ASSET',
    });
    // log.assets names a url for the sticker, and nothing is passed for it.
    const withUrl = {
      ...sticker.log,
      assets: [{ id: 'sticker.checker', hash: 'a'.repeat(64), url: 'https://example.com/s.png' }],
    };
    await expect(
      renderer.render({ original: sticker.original, editLog: withUrl }),
    ).rejects.toMatchObject({
      name: 'MISSING_ASSET',
    });
    // A successful render with the bytes passed.
    const font = new Uint8Array(readFileSync(join(fixtures, 'assets', 'Roboto-Regular.ttf')));
    const ok = await renderer.render({
      original: text.original,
      editLog: text.log,
      assets: [{ id: 'font.roboto', bytes: font }],
    });
    expect(ok.hash).toBe(text.hash);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(reads.calls).toEqual([]);
  });

  it('records a read, so the check above can fail', async () => {
    reads.calls.length = 0;
    const fs = await import('node:fs/promises');
    await fs.readFile(join(fixtures, 'goldens.json'));
    expect(reads.calls).toHaveLength(1);
  });
});
