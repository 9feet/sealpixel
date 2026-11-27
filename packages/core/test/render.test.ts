import { loadSealpixelWasm } from '@sealpixel/wasm';
import { describe, expect, it } from 'vitest';
import { createEditLog, render } from '../src/index.js';

const wasmPromise = loadSealpixelWasm();

async function fixturePng() {
  const wasm = await wasmPromise;
  const data = new Uint8Array(4 * 3 * 4);
  for (let i = 0; i < data.length; i += 4) data.set([i, 255 - i, 128, 255], i);
  return { wasm, bytes: wasm.encode({ width: 4, height: 3, data }, '{"format":"png"}') };
}

describe('render', () => {
  it('renders the empty log to byte-identical output twice', async () => {
    const { bytes } = await fixturePng();
    const log = createEditLog({ id: 'fixture', width: 4, height: 3 });
    const a = await render(bytes, log, { output: { format: 'image/png' } });
    const b = await render(bytes, log, { output: { format: 'image/png' } });
    expect(a.hash).toBe(b.hash);
    expect(a.bytes).toEqual(bytes);
    expect(a.width).toBe(4);
    expect(a.mimeType).toBe('image/png');
    expect(Object.keys(a.timings).sort()).toEqual(['decode', 'encode', 'render']);
  });

  it('keeps the ICC profile of the source in every output format', async () => {
    const wasm = await wasmPromise;
    // A profile with a valid ICC header: size, `RGB ` data colour space, `acsp`.
    const icc = new Uint8Array(160);
    icc.set([0, 0, 0, 160], 0);
    icc.set([0x52, 0x47, 0x42, 0x20], 16);
    icc.set([0x61, 0x63, 0x73, 0x70], 36);
    const data = new Uint8Array(4 * 3 * 4).fill(200);
    const source = wasm.encode({ width: 4, height: 3, data }, '{"format":"jpeg"}', icc);
    expect(wasm.decode(source).icc).toEqual(icc);
    const log = createEditLog({ id: 'profiled', width: 4, height: 3 });
    for (const format of ['image/png', 'image/jpeg', 'image/webp'] as const) {
      const result = await render(source, log, { output: { format } });
      expect(wasm.decode(result.bytes).icc, format).toEqual(icc);
    }
    // A decoded source passed as pixels keeps its profile; a bare buffer gives
    // a file without one.
    const bare = await render(wasm.decode(source), log, { output: { format: 'image/png' } });
    expect(wasm.decode(bare.bytes).icc).toEqual(icc);
    const plain = await render({ width: 4, height: 3, data }, log, {
      output: { format: 'image/png' },
    });
    expect(wasm.decode(plain.bytes).icc).toBeUndefined();
  });

  it('returns a manifest on request, with the plan and the pixel hash', async () => {
    const { wasm, bytes } = await fixturePng();
    const log = createEditLog({ id: 'fixture', width: 4, height: 3 });
    const plain = await render(bytes, log, { output: { format: 'image/png' } });
    expect(plain.manifest).toBeUndefined();
    const a = await render(bytes, log, { output: { format: 'image/jpeg' }, manifest: true });
    const b = await render(bytes, log, { output: { format: 'image/jpeg' }, manifest: true });
    const m = a.manifest;
    expect(m).toBeDefined();
    if (!m) return;
    expect(m.version).toBe(1);
    expect(m.source).toEqual({
      width: 4,
      height: 3,
      hash: wasm.sha256Hex(bytes),
      mimeType: 'image/png',
    });
    expect(m.editLog).toEqual({ log, index: 0 });
    expect(m.editLogHash).toMatch(/^[0-9a-f]{64}$/);
    expect(m.plan).toEqual({
      version: 1,
      source: { width: 4, height: 3 },
      bufferScale: 1,
      stages: [],
    });
    expect(m.kernels).toBeUndefined();
    expect(m.plugins).toEqual({});
    expect(m.renderer).toEqual(wasm.identity());
    expect(m.renderer.binarySha256).toMatch(/^[0-9a-f]{64}$/);
    expect(m.output.options).toEqual({ format: 'jpeg' });
    expect(m.output.width).toBe(4);
    expect(m.output.pixelHash).toBe(wasm.pixelHash(wasm.decode(bytes)));
    expect(m.output.byteHash).toBe(a.hash);
    expect(m.renderHash).toMatch(/^[0-9a-f]{64}$/);
    expect(b.manifest).toEqual(m);
    expect(Object.keys(a.timings)).toContain('manifest');
  });

  it('refuses a manifest for a preview render before rendering', async () => {
    const { bytes } = await fixturePng();
    const log = createEditLog({ id: 'fixture', width: 4, height: 3 });
    await expect(
      render(bytes, log, { output: { format: 'image/png' }, mode: 'preview', manifest: true }),
    ).rejects.toMatchObject({ name: 'INVALID_REQUEST' });
  });

  it('needs a source hash for the manifest when the source is a buffer', async () => {
    const { wasm, bytes } = await fixturePng();
    const image = wasm.decode(bytes);
    const log = createEditLog({ id: 'fixture', width: 4, height: 3 });
    await expect(
      render(image, log, { output: { format: 'image/png' }, manifest: true }),
    ).rejects.toMatchObject({ name: 'INVALID_REQUEST' });
    const hash = wasm.sha256Hex(bytes);
    const withHash = await render(image, log, {
      output: { format: 'image/png' },
      manifest: true,
      sourceHash: hash,
    });
    expect(withHash.manifest?.source.hash).toBe(hash);
  });

  it('rejects a truth render whose buffer does not match the source', async () => {
    const { bytes } = await fixturePng();
    const log = createEditLog({ id: 'fixture', width: 8, height: 6 });
    await expect(render(bytes, log, { output: { format: 'image/png' } })).rejects.toMatchObject({
      name: 'SOURCE_MISMATCH',
    });
  });

  it('surfaces core error codes', async () => {
    const log = createEditLog({ id: 'x', width: 1, height: 1 });
    await expect(
      render(new Uint8Array([1, 2, 3]), log, { output: { format: 'image/png' } }),
    ).rejects.toMatchObject({ name: 'UNSUPPORTED_FORMAT' });
  });

  it('honours an already-aborted signal', async () => {
    const { bytes } = await fixturePng();
    const log = createEditLog({ id: 'fixture', width: 4, height: 3 });
    const controller = new AbortController();
    controller.abort();
    await expect(
      render(bytes, log, { output: { format: 'image/png' }, signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'ABORTED' });
  });
});
