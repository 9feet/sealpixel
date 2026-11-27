import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  createEditorSession,
  type EditorSession,
  InlineRenderer,
  readEmbeddedState,
} from '@sealpixel/core';
import { allPlugins } from '@sealpixel/plugins';
import { loadSealpixelWasm } from '@sealpixel/wasm';
import { afterEach, describe, expect, it } from 'vitest';
import { fixturesDir } from '../src/node.js';
import { defaultRegistry } from '../src/registry.js';

const png = new Uint8Array(readFileSync(join(fixturesDir(), 'images', 'landscape-120x80.png')));
const other = new Uint8Array(readFileSync(join(fixturesDir(), 'images', 'rgba-checker-32x32.png')));
const sessions: EditorSession[] = [];

function make(extra: Partial<Parameters<typeof createEditorSession>[0]> = {}) {
  const s = createEditorSession({ plugins: allPlugins, preview: { debounceMs: 5 }, ...extra });
  sessions.push(s);
  return s;
}

afterEach(() => {
  for (const s of sessions.splice(0)) s.dispose();
});

describe('EditorSession', () => {
  it('exports bytes that are a BlobPart, backed by their own ArrayBuffer', async () => {
    const s = make();
    await s.load(png, { id: 'blob' });
    const result = await s.export({ output: { format: 'image/png' } });
    // Type-level: this line fails to compile if `bytes` is only Uint8Array<ArrayBufferLike>.
    const blob = new Blob([result.bytes], { type: result.mimeType });
    expect(blob.size).toBe(result.bytes.byteLength);
    expect(result.bytes.buffer).toBeInstanceOf(ArrayBuffer);
    expect(result.bytes.byteOffset).toBe(0);
  });

  it('loads a File, exposes the descriptor, and previews', async () => {
    const s = make();
    const file = new File([png], 'landscape.png', { type: 'image/png' });
    const d = await s.load(file);
    expect(d).toMatchObject({ id: 'landscape', width: 120, height: 80, mimeType: 'image/png' });
    expect(d.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(s.getState().status).toBe('ready');
    await s.whenIdle();
    const preview = s.getState().preview;
    expect(preview?.image.width).toBe(120);
    expect(preview?.geometry.actualOut).toEqual({ width: 120, height: 80 });
  });

  it('dispatch, undo, redo and timeTravel drive document and preview', async () => {
    const s = make();
    await s.load(png, { id: 'l' });
    s.dispatch({ type: 'finetune.set', id: 'a', params: { brightness: 0.5 } });
    s.dispatch({ type: 'crop.set', id: 'b', rotation: 1.5707963267948966 });
    expect(s.getDocument().finetune.brightness).toBe(0.5);
    await s.whenIdle();
    expect(s.getState().preview?.geometry.actualOut).toEqual({ width: 80, height: 120 });
    s.undo();
    expect(s.canRedo()).toBe(true);
    await s.whenIdle();
    expect(s.getState().preview?.geometry.actualOut).toEqual({ width: 120, height: 80 });
    s.redo();
    s.timeTravel(0);
    expect(s.getDocument().finetune.brightness).toBe(0);
    expect(s.getEditLog()).toMatchObject({ index: 0 });
    expect(s.getEditLog().log.ops).toHaveLength(2);
    expect(() => make().dispatch({ type: 'finetune.reset', id: 'x' })).toThrow(
      expect.objectContaining({ name: 'NO_SOURCE' }),
    );
  });

  it('applies only the last of many rapid dispatches to the preview', async () => {
    const s = make({ preview: { debounceMs: 20 } });
    await s.load(png, { id: 'l' });
    await s.whenIdle();
    let applied = 0;
    let lastVersion = s.getState().preview?.version ?? -1;
    s.subscribe((st) => {
      if (st.preview && st.preview.version !== lastVersion) {
        lastVersion = st.preview.version;
        applied++;
      }
    });
    for (let i = 0; i < 50; i++) {
      s.dispatch({ type: 'finetune.set', id: `op${i}`, params: { brightness: (i - 25) / 50 } });
    }
    await s.whenIdle();
    expect(applied).toBe(1);
    expect(s.getState().preview?.version).toBe(s.getState().version);
  });

  it('resumes from a saved state and rejects the wrong image', async () => {
    const a = make();
    await a.load(png, { id: 'l' });
    for (let i = 0; i < 5; i++)
      a.dispatch({ type: 'finetune.set', id: `op${i}`, params: { contrast: i / 10 } });
    a.timeTravel(3);
    const saved = JSON.parse(JSON.stringify(a.getEditLog()));
    const previewA = await a.renderPreview();

    const b = make();
    await b.load(png, { editLog: saved });
    expect(b.getEditLog().index).toBe(3);
    expect(b.getDocument()).toEqual(a.getDocument());
    const previewB = await b.renderPreview();
    expect(Buffer.from(previewB.image.data).equals(Buffer.from(previewA.image.data))).toBe(true);
    b.dispatch({ type: 'filter.set', id: 'new', preset: 'sepia' });
    expect(b.getEditLog().log.ops.map((o) => o.id)).toEqual(['op0', 'op1', 'op2', 'new']);

    const c = make();
    await expect(c.load(other, { editLog: saved })).rejects.toMatchObject({
      name: 'SOURCE_MISMATCH',
    });
    const d = make();
    await expect(
      d.load(png, { editLog: { ...saved.log, ops: [{ type: 'nope.x', id: '1' }] } }),
    ).rejects.toMatchObject({ name: 'UNKNOWN_PLUGIN' });
  });

  it('exports and downloads through saveFile with a deterministic filename, and embeds the log', async () => {
    const saved: { bytes: Uint8Array; filename: string; mimeType: string }[] = [];
    const s = make({
      saveFile: (bytes, filename, mimeType) => void saved.push({ bytes, filename, mimeType }),
    });
    await s.load(png, { id: 'landscape' });
    s.dispatch({ type: 'filter.set', id: 'a', preset: 'grayscale' });
    const { filename, result } = await s.download({
      output: { format: 'image/jpeg' },
      embedEditLog: true,
    });
    expect(filename).toBe(`landscape-${result.hash.slice(0, 8)}.jpg`);
    expect(saved[0]?.mimeType).toBe('image/jpeg');
    const state = readEmbeddedState(saved[0]?.bytes as Uint8Array, defaultRegistry);
    expect(state?.log.ops).toHaveLength(1);
    const wasm = await loadSealpixelWasm();
    expect(wasm.sha256Hex(saved[0]?.bytes as Uint8Array)).toBe(result.hash);
  });

  it('registers uploaded assets and keeps them in the log', async () => {
    const s = make();
    await s.load(png, { id: 'l' });
    const decl = await s.addAsset(other, { id: 'sticker.checker' });
    expect(decl.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(s.getEditLog().log.assets).toEqual([decl]);
    s.dispatch({
      type: 'sticker.add',
      id: 'a',
      asset: 'sticker.checker',
      rect: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
    });
    const preview = await s.renderPreview();
    expect(preview.image.width).toBe(120);
    const out = await s.export({ output: { format: 'image/png' } });
    expect(out.hash).toMatch(/^[0-9a-f]{64}$/);
    // A second session resumes the log: the asset is declared but its bytes are not reachable.
    const b = make();
    await b.load(png, { editLog: s.getEditLog() });
    expect(b.getEditLog().log.assets?.[0]?.id).toBe('sticker.checker');
  });

  it('builds the working copy in the browser above the client limits and refuses to download', async () => {
    const saved: string[] = [];
    const s = make({
      limits: { maxClientMegapixels: 0.001 },
      workingCopy: { maxSide: 40 },
      saveFile: (_bytes, filename) => void saved.push(filename),
    });
    const d = await s.load(png, { id: 'big' });
    expect(d).toMatchObject({ width: 120, height: 80 });
    expect(s.getState().resident).toBe(false);
    await s.whenIdle();
    expect(s.getState().preview?.image.width).toBe(40);
    s.dispatch({ type: 'finetune.set', id: 'a', params: { brightness: 0.3 } });
    await expect(s.download({ output: { format: 'image/png' } })).rejects.toMatchObject({
      name: 'NOT_RESIDENT',
    });
    await expect(s.export({ output: { format: 'image/png' } })).rejects.toMatchObject({
      name: 'NOT_RESIDENT',
    });
    expect(saved).toEqual([]);
    // The log still describes the full resolution, for a render outside the browser.
    expect(s.getEditLog().log.source).toMatchObject({ width: 120, height: 80 });
  });

  it('downloads with a file name outside Latin-1', async () => {
    const saved: string[] = [];
    const s = make({ saveFile: (_bytes, filename) => void saved.push(filename) });
    const d = await s.load(new File([png], '写真.png', { type: 'image/png' }));
    expect(d).toMatchObject({ id: '写真', width: 120, height: 80 });
    const { result } = await s.download({ output: { format: 'image/png' } });
    expect(saved).toEqual([`写真-${result.hash.slice(0, 8)}.png`]);
  });

  it('refuses local export when the image is not resident', async () => {
    const s = make({ limits: { maxClientMegapixels: 0.001 } });
    await s.load(png, { id: 'l' });
    expect(s.getState().resident).toBe(false);
    await s.whenIdle();
    expect(s.getState().preview).not.toBeNull();
    await expect(s.export({ output: { format: 'image/png' } })).rejects.toMatchObject({
      name: 'NOT_RESIDENT',
    });
    const big = make({ limits: { maxClientBytes: 10 } });
    await expect(big.load(png)).rejects.toMatchObject({ name: 'TOO_LARGE' });
  });

  it('loads an original of up to 50 MB by default, and refuses a larger one before it decodes', async () => {
    // A camera JPEG of 45 to 60 megapixels is 20 to 35 MB. The byte limit is
    // checked before the decode, and the decoder stops at the PNG end chunk,
    // so a small PNG padded with zeros stands in for a large file.
    const padded = (size: number) => {
      const bytes = new Uint8Array(size);
      bytes.set(png);
      return bytes;
    };
    const s = make();
    const d = await s.load(padded(20e6 + 1), { id: 'l' });
    expect(d).toMatchObject({ width: 120, height: 80 });
    await expect(make().load(padded(50e6 + 1))).rejects.toMatchObject({
      name: 'TOO_LARGE',
      message: '50000001 bytes exceed the client limit of 50000000',
    });
  });

  it('applies its megapixel limit to a renderer it did not build', async () => {
    // A shared worker starts with its own limit; the session that loads decides.
    const renderer = new InlineRenderer({
      plugins: allPlugins,
      maxClientMegapixels: 16,
      workingCopyMaxSide: 2048,
    });
    try {
      const small = make({ renderer, limits: { maxClientMegapixels: 0.001 } });
      await small.load(png, { id: 'l' });
      expect(small.getState().resident).toBe(false);
      await expect(small.export({ output: { format: 'image/png' } })).rejects.toMatchObject({
        name: 'NOT_RESIDENT',
      });
      small.dispose();
      const wide = make({ renderer, limits: { maxClientMegapixels: 100 } });
      await wide.load(png, { id: 'l' });
      expect(wide.getState().resident).toBe(true);
      const out = await wide.export({ output: { format: 'image/png' } });
      expect(out.width).toBe(120);
    } finally {
      renderer.dispose();
    }
  });
});
