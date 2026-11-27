import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type EditLog, SealpixelError } from '@sealpixel/core';
import { allPlugins, DEFAULT_FONT, defaultPlugins, stickerPlugin } from '@sealpixel/plugins';
import { loadSealpixelWasm } from '@sealpixel/wasm';
import { describe, expect, it } from 'vitest';
import { assetDeclarations, createRenderer } from '../src/index.js';

const fixtures = join(import.meta.dirname, '..', '..', '..', 'fixtures');
const goldens = JSON.parse(readFileSync(join(fixtures, 'goldens.json'), 'utf8')) as {
  cases: { id: string; image: string; log: EditLog; hash: string }[];
};
const golden = (id: string) => {
  const c = goldens.cases.find((x) => x.id === id);
  if (!c) throw new Error(`no golden ${id}`);
  return { ...c, original: new Uint8Array(readFileSync(join(fixtures, 'images', c.image))) };
};
const read = (...path: string[]) => new Uint8Array(readFileSync(join(fixtures, ...path)));
const font = read('assets', 'Roboto-Regular.ttf');
const checker = read('images', 'rgba-checker-32x32.png');
const gradient = read('images', 'rgb-gradient-64x48.png');
const wasm = await loadSealpixelWasm();
const text = golden('ops/annotate-text-roboto');
const sticker = golden('ops/sticker-add-update');

async function errorOf(promise: Promise<unknown>): Promise<SealpixelError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(SealpixelError);
    return error as SealpixelError;
  }
  throw new Error('expected a rejection');
}

describe('assets come from the host only', () => {
  const renderer = createRenderer({ plugins: defaultPlugins });

  it('throws MISSING_ASSET with the id for a text log without assets', async () => {
    const error = await errorOf(renderer.render({ original: text.original, editLog: text.log }));
    expect(error.name).toBe('MISSING_ASSET');
    expect(error.details).toEqual({ assetId: 'font.roboto' });
  });

  it('renders the golden with the font bytes passed to render()', async () => {
    const result = await renderer.render({
      original: text.original,
      editLog: text.log,
      assets: [{ id: 'font.roboto', bytes: font }],
    });
    expect(result.hash).toBe(text.hash);
  });

  it('renders the golden with the font bytes passed to createRenderer()', async () => {
    const withFont = createRenderer({
      plugins: defaultPlugins,
      assets: [{ id: 'font.roboto', bytes: font }],
    });
    const result = await withFont.render({ original: text.original, editLog: text.log });
    expect(result.hash).toBe(text.hash);
  });

  it('throws SOURCE_MISMATCH with the id for bytes whose sha256 differs from the declaration', async () => {
    const error = await errorOf(
      renderer.render({
        original: text.original,
        editLog: text.log,
        assets: [{ id: 'font.roboto', bytes: checker }],
      }),
    );
    expect(error.name).toBe('SOURCE_MISMATCH');
    expect(error.details).toEqual({ assetId: 'font.roboto' });
  });

  it('checks bytes against a declaration in log.assets', async () => {
    const stickers = createRenderer({ plugins: [...defaultPlugins, stickerPlugin] });
    const declared = (hash: string) => ({
      ...sticker.log,
      assets: [{ id: 'sticker.checker', hash }],
    });
    const ok = await stickers.render({
      original: sticker.original,
      editLog: declared(wasm.sha256Hex(checker)),
      assets: [{ id: 'sticker.checker', bytes: checker }],
    });
    expect(ok.hash).toBe(sticker.hash);
    const error = await errorOf(
      stickers.render({
        original: sticker.original,
        editLog: declared('e'.repeat(64)),
        assets: [{ id: 'sticker.checker', bytes: checker }],
      }),
    );
    expect(error).toMatchObject({
      name: 'SOURCE_MISMATCH',
      details: { assetId: 'sticker.checker' },
    });
  });

  it('lets assets of render() win over assets of createRenderer()', async () => {
    const wrongShared = createRenderer({
      plugins: defaultPlugins,
      assets: [{ id: 'font.roboto', bytes: checker }],
    });
    const result = await wrongShared.render({
      original: text.original,
      editLog: text.log,
      assets: [{ id: 'font.roboto', bytes: font }],
    });
    expect(result.hash).toBe(text.hash);
  });

  it('renders two logs with the same id and different bytes, each with its own bytes', async () => {
    // No declaration for the id, so both byte arrays pass the check.
    const stickers = createRenderer({ plugins: [...defaultPlugins, stickerPlugin] });
    const withBytes = (bytes: Uint8Array) =>
      stickers.render({
        original: sticker.original,
        editLog: sticker.log,
        assets: [{ id: 'sticker.checker', bytes }],
      });
    const first = await withBytes(checker);
    expect(first.hash).toBe(sticker.hash);
    const second = await withBytes(gradient);
    expect(second.hash).not.toBe(first.hash);
    const third = await withBytes(checker);
    expect(third.hash).toBe(sticker.hash);
    // And a render without the bytes does not find the earlier ones.
    const error = await errorOf(
      stickers.render({ original: sticker.original, editLog: sticker.log }),
    );
    expect(error).toMatchObject({ name: 'MISSING_ASSET', details: { assetId: 'sticker.checker' } });
  });

  it('leaves no asset in the core after a render, also after a failed one', async () => {
    const stickers = createRenderer({ plugins: [...defaultPlugins, stickerPlugin] });
    await stickers.render({
      original: sticker.original,
      editLog: sticker.log,
      assets: [{ id: 'sticker.checker', bytes: checker }],
    });
    expect(wasm.assetHas('sticker.checker')).toBe(false);
    // The bytes go into the core, then the render fails on a missing font.
    const both = { ...sticker.log, ops: [...sticker.log.ops, ...text.log.ops] } as EditLog;
    const error = await errorOf(
      stickers.render({
        original: sticker.original,
        editLog: both,
        assets: [{ id: 'sticker.checker', bytes: checker }],
      }),
    );
    expect(error).toMatchObject({ name: 'MISSING_ASSET', details: { assetId: 'font.roboto' } });
    expect(wasm.assetHas('sticker.checker')).toBe(false);
  });

  it('keeps concurrent renders apart', async () => {
    const stickers = createRenderer({ plugins: [...defaultPlugins, stickerPlugin] });
    const withBytes = (bytes: Uint8Array) =>
      stickers.render({
        original: sticker.original,
        editLog: sticker.log,
        assets: [{ id: 'sticker.checker', bytes }],
      });
    const alone = (await withBytes(gradient)).hash;
    const results = await Promise.all([
      withBytes(checker),
      withBytes(gradient),
      withBytes(checker),
      withBytes(gradient),
    ]);
    expect(results.map((r) => r.hash)).toEqual([sticker.hash, alone, sticker.hash, alone]);
  });
});

describe('assetDeclarations', () => {
  it('lists the first-party fonts and a configured sticker library, with no I/O', () => {
    const library = {
      id: 'sticker.logo',
      hash: 'f'.repeat(64),
      url: 'https://cdn.example/logo.png',
    };
    const plugins = allPlugins.map((p) =>
      p.id === 'sticker' ? stickerPlugin.configure({ library: [library] }) : p,
    );
    const list = assetDeclarations(plugins);
    expect(list).toContainEqual({
      id: 'font.roboto',
      sha256: DEFAULT_FONT.hash,
      url: DEFAULT_FONT.url,
    });
    expect(list).toContainEqual({ id: 'sticker.logo', sha256: library.hash, url: library.url });
    expect(new Set(list.map((a) => a.id)).size).toBe(list.length);
  });

  it('adds the entries of log.assets, and a plugin declaration wins over the log', () => {
    const list = assetDeclarations(defaultPlugins, {
      assets: [
        { id: 'upload.1', hash: 'a'.repeat(64) },
        { id: 'font.roboto', hash: 'b'.repeat(64), url: 'https://elsewhere.example/font.ttf' },
      ],
    });
    expect(list).toContainEqual({ id: 'upload.1', sha256: 'a'.repeat(64) });
    expect(list.filter((a) => a.id === 'font.roboto')).toEqual([
      { id: 'font.roboto', sha256: DEFAULT_FONT.hash, url: DEFAULT_FONT.url },
    ]);
  });
});
