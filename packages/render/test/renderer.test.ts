import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  canonicalJson,
  createRegistry,
  type EditLog,
  type OutputOptions,
  render,
  SealpixelError,
} from '@sealpixel/core';
import { defaultPlugins, watermarkPlugin } from '@sealpixel/plugins';
import { loadSealpixelWasm } from '@sealpixel/wasm';
import { describe, expect, it } from 'vitest';
import { createRenderer } from '../src/index.js';

const fixtures = join(import.meta.dirname, '..', '..', '..', 'fixtures');
const image = (name: string) => new Uint8Array(readFileSync(join(fixtures, 'images', name)));
const goldens = JSON.parse(readFileSync(join(fixtures, 'goldens.json'), 'utf8')) as {
  cases: { id: string; image: string; log: EditLog; output: OutputOptions; hash: string }[];
};
const golden = (id: string) => {
  const c = goldens.cases.find((x) => x.id === id);
  if (!c) throw new Error(`no golden ${id}`);
  return c;
};

const png = image('landscape-120x80.png');
const wasm = await loadSealpixelWasm();
const registry = createRegistry(defaultPlugins);
const renderer = createRenderer({ plugins: defaultPlugins });

const log = {
  version: 1,
  source: { id: 'landscape', width: 120, height: 80, hash: wasm.sha256Hex(png) },
  plugins: registry.pluginVersions(),
  ops: [
    { type: 'filter.set', id: 'a', preset: 'sepia' },
    { type: 'crop.set', id: 'b', rotation: 0.2 },
  ],
} as unknown as EditLog;

/** A PNG signature and IHDR that claim `width`×`height`, with no pixel data. */
function pngHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(SealpixelError);
    return (error as SealpixelError).name;
  }
  throw new Error('expected a rejection');
}

describe('createRenderer', () => {
  it('renders a golden to its recorded hash, the same as core render()', async () => {
    const c = golden('ops/full-pipeline');
    const original = image(c.image);
    const result = await renderer.render({ original, editLog: c.log, output: c.output });
    expect(result.hash).toBe(c.hash);
    expect(wasm.sha256Hex(result.bytes)).toBe(c.hash);
    const local = await render(original, c.log, { output: c.output, registry, wasm });
    expect(result.hash).toBe(local.hash);
    expect(result).toMatchObject({ width: local.width, height: local.height });
    expect(result.mimeType).toBe('image/png');
    expect(Object.keys(result.timings).sort()).toEqual([
      'check',
      'decode',
      'encode',
      'render',
      'total',
    ]);
  });

  it('defaults to PNG and renders every op without upTo', async () => {
    const result = await renderer.render({ original: png, editLog: log });
    const local = await render(png, log, { output: { format: 'image/png' }, registry, wasm });
    expect(result.hash).toBe(local.hash);
  });

  it('stream() yields the same bytes', async () => {
    const result = await renderer.render({ original: png, editLog: log });
    const chunks: Uint8Array[] = [];
    for await (const chunk of result.stream()) chunks.push(chunk);
    const joined = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0));
    let offset = 0;
    for (const c of chunks) {
      joined.set(c, offset);
      offset += c.byteLength;
    }
    expect(wasm.sha256Hex(joined)).toBe(result.hash);
    // Each call is a new stream.
    expect(result.stream()).not.toBe(result.stream());
  });

  it('loads the core from wasm.module', async () => {
    const path = join(
      import.meta.dirname,
      '..',
      '..',
      'wasm',
      'dist',
      'generated',
      'sealpixel_core_bg.wasm',
    );
    const r = createRenderer({ plugins: defaultPlugins, wasm: { module: path } });
    const c = golden('ops/full-pipeline');
    expect((await r.render({ original: image(c.image), editLog: c.log })).hash).toBe(c.hash);
  });
});

describe('verify', () => {
  const output = { format: 'image/jpeg', quality: 0.8 } as const;

  it('verifies a render against its manifest and its file', async () => {
    const result = await renderer.render({ original: png, editLog: log, output, manifest: true });
    const m = result.manifest;
    expect(m).toBeDefined();
    if (!m) return;
    expect(m.source.hash).toBe(wasm.sha256Hex(png));
    expect(m.plan?.stages?.map((s) => s.kind)).toEqual(['crop', 'color']);
    expect(m.plugins).toEqual(registry.pluginVersions());
    expect(m.output.byteHash).toBe(result.hash);

    const report = await renderer.verify({ manifest: m, original: png, output: result.bytes });
    expect(report.verified).toBe(true);
    expect(report.checks.renderer.ok).toBe(true);
    expect(report.checks.output).toMatchObject({ ok: true, bytesIdentical: true });
    // A stored manifest comes back as JSON.
    const again = await renderer.verify({
      manifest: JSON.parse(JSON.stringify(m)),
      original: png,
    });
    expect(again.verified).toBe(true);
    expect(again.checks.output).toBeUndefined();
  });

  it('keeps a tagged file verified on its pixels and says the bytes differ', async () => {
    const result = await renderer.render({ original: png, editLog: log, output, manifest: true });
    // A COM segment after SOI, as a signer or a tagger inserts its own data.
    const tagged = new Uint8Array(result.bytes.length + 13);
    tagged.set(result.bytes.subarray(0, 2), 0);
    tagged.set([0xff, 0xfe, 0x00, 0x0b, 115, 105, 103, 110, 101, 100, 33, 33, 33], 2);
    tagged.set(result.bytes.subarray(2), 15);
    const report = await renderer.verify({
      manifest: result.manifest,
      original: png,
      output: tagged,
    });
    expect(report.verified).toBe(true);
    expect(report.checks.output).toMatchObject({ ok: true, bytesIdentical: false });
  });

  it('fails the right check for another source, an edited log and another file', async () => {
    const result = await renderer.render({ original: png, editLog: log, output, manifest: true });
    const m = result.manifest;
    if (!m) throw new Error('no manifest');

    const otherSource = await renderer.verify({
      manifest: m,
      original: image('landscape-120x80.jpg'),
    });
    expect(otherSource.verified).toBe(false);
    expect(otherSource.checks.source.ok).toBe(false);
    expect(otherSource.checks.pixels.ok).toBe(false);

    const edited = JSON.parse(JSON.stringify(m)) as typeof m;
    if (!edited.editLog) throw new Error('no edit log');
    (edited.editLog.log.ops[0] as { preset: string }).preset = 'noir';
    const editedLog = await renderer.verify({ manifest: edited, original: png });
    expect(editedLog.verified).toBe(false);
    expect(editedLog.checks.editLog.ok).toBe(false);

    const other = await renderer.render({ original: png, editLog: { ...log, ops: [] }, output });
    const otherFile = await renderer.verify({ manifest: m, original: png, output: other.bytes });
    expect(otherFile.verified).toBe(false);
    expect(otherFile.checks.output).toMatchObject({ ok: false, bytesIdentical: false });
    expect(otherFile.checks.pixels.ok).toBe(true);
  });

  it('works as a detached function and reports a manifest without a log', async () => {
    const { verify } = renderer;
    const result = await renderer.render({ original: png, editLog: log, output, manifest: true });
    const report = await verify({ manifest: result.manifest, original: png });
    expect(report.verified).toBe(true);
    // A manifest the native CLI writes carries a plan and no log.
    const fromCli = { ...result.manifest, editLog: undefined, editLogHash: undefined };
    const cli = await verify({ manifest: JSON.parse(JSON.stringify(fromCli)), original: png });
    expect(cli.verified).toBe(false);
    expect(cli.checks.source.ok).toBe(true);
    expect(cli.checks.editLog).toMatchObject({ ok: false });
    expect(cli.checks.editLog.detail).toContain('sealpixel verify');
    expect(cli.checks.pixels.ok).toBe(false);
  });

  it('reports a render it cannot run as a failed check, not an error', async () => {
    const result = await renderer.render({ original: png, editLog: log, output, manifest: true });
    const m = result.manifest;
    if (!m) throw new Error('no manifest');
    // The same log under a stricter option set.
    const strict = createRenderer({
      plugins: defaultPlugins,
      pluginOptions: { filter: { presets: ['grayscale'], enforce: true } },
    });
    const report = await strict.verify({ manifest: m, original: png });
    expect(report.verified).toBe(false);
    expect(report.checks.pixels.ok).toBe(false);
    expect(report.checks.pixels.detail).toContain('not rendered');
  });

  it('takes the assets the render was given per request', async () => {
    const c = golden('ops/annotate-text-roboto');
    const original = image(c.image);
    const font = new Uint8Array(readFileSync(join(fixtures, 'assets', 'Roboto-Regular.ttf')));
    const assets = [{ id: 'font.roboto', bytes: font }];
    const bare = createRenderer({ plugins: defaultPlugins });
    const result = await bare.render({ original, editLog: c.log, assets, manifest: true });
    const withAssets = await bare.verify({ manifest: result.manifest, original, assets });
    expect(withAssets.verified).toBe(true);
    const without = await bare.verify({ manifest: result.manifest, original });
    expect(without.verified).toBe(false);
    expect(without.checks.pixels.detail).toContain('MISSING_ASSET');
  });

  it('holds the output file to the limits', async () => {
    const result = await renderer.render({ original: png, editLog: log, output, manifest: true });
    const report = await renderer.verify({
      manifest: result.manifest,
      original: png,
      output: pngHeader(30000, 30000),
    });
    expect(report.verified).toBe(false);
    expect(report.checks.pixels.ok).toBe(true);
    expect(report.checks.output?.detail).toContain('not compared');
  });

  it('names the manifest log size in UTF-8 bytes, the unit of maxLogBytes', async () => {
    const wide = {
      ...log,
      ops: [{ type: 'annotate.add', id: '€'.repeat(400), shape: 'rect' }],
    } as unknown as EditLog;
    const result = await renderer.render({ original: png, editLog: log, output, manifest: true });
    const manifest = structuredClone(result.manifest) as unknown as {
      editLog: { log: unknown; index: number };
    };
    manifest.editLog = { log: wide, index: 0 };
    const r = createRenderer({ plugins: defaultPlugins, limits: { maxLogBytes: 1000 } });
    const bytes = new TextEncoder().encode(canonicalJson({ log: wide, index: 0 })).byteLength;
    await expect(r.verify({ manifest, original: png })).rejects.toThrow(
      `the manifest's edit log of ${bytes} bytes exceeds 1000`,
    );
  });

  it('refuses a manifest it cannot read', async () => {
    await expect(
      renderer.verify({ manifest: { version: 2 }, original: png }),
    ).rejects.toMatchObject({
      name: 'INVALID_REQUEST',
    });
  });
});

describe('the metadata of the original', () => {
  it('keeps the ICC profile and nothing else', async () => {
    const icc = new Uint8Array(160);
    icc.set([0, 0, 0, 160], 0);
    icc.set([0x52, 0x47, 0x42, 0x20], 16); // 'RGB '
    icc.set([0x61, 0x63, 0x73, 0x70], 36); // 'acsp'
    const decoded = wasm.decode(png);
    const original = wasm.encode(decoded, '{"format":"png"}', icc);
    expect(wasm.decode(original).icc).toEqual(icc);
    const editLog = { ...log, source: { ...log.source, hash: wasm.sha256Hex(original) } };
    for (const format of ['image/png', 'image/jpeg', 'image/webp'] as const) {
      const result = await renderer.render({ original, editLog, output: { format } });
      const out = wasm.decode(result.bytes);
      expect(out.icc, format).toEqual(icc);
      expect(out.mimeType).toBe(format);
    }
    // The same log over the same pixels without a profile: a file without one.
    const bare = await renderer.render({
      original: png,
      editLog: log,
      output: { format: 'image/png' },
    });
    expect(wasm.decode(bare.bytes).icc).toBeUndefined();
  });
});

describe('limits throw TOO_LARGE before any decode', () => {
  it('refuses an original above maxBytes, even one that is not an image', async () => {
    const r = createRenderer({ plugins: defaultPlugins, limits: { maxBytes: 10 } });
    await expect(codeOf(r.render({ original: new Uint8Array(11), editLog: log }))).resolves.toBe(
      'TOO_LARGE',
    );
    // Within the limit the same bytes reach the header reader.
    await expect(
      codeOf(r.render({ original: new Uint8Array(10), editLog: log })),
    ).resolves.not.toBe('TOO_LARGE');
  });

  it('refuses a header above maxMegapixels, although the pixels would not decode', async () => {
    const huge = pngHeader(20_000, 20_000);
    await expect(codeOf(renderer.render({ original: huge, editLog: log }))).resolves.toBe(
      'TOO_LARGE',
    );
    await expect(renderer.render({ original: huge, editLog: log })).rejects.toThrow(
      /400\.0 MP exceed 80 MP \(needs about 9856 MB\)/,
    );
    // The same header within the limit gets as far as the decoder.
    const noHash = { ...log, source: { id: 'landscape', width: 120, height: 80 } };
    await expect(
      codeOf(renderer.render({ original: pngHeader(120, 80), editLog: noHash })),
    ).resolves.toBe('DECODE_FAILED');
  });

  it('refuses a log above maxLogBytes before it is parsed or the original decoded', async () => {
    const r = createRenderer({ plugins: defaultPlugins, limits: { maxLogBytes: 1000 } });
    const big = { junk: 'x'.repeat(1000) };
    await expect(codeOf(r.render({ original: pngHeader(120, 80), editLog: big }))).resolves.toBe(
      'TOO_LARGE',
    );
    // Counted in UTF-8 bytes: 400 three-byte characters are 1200 bytes.
    const wide = { junk: '€'.repeat(400) };
    await expect(r.render({ original: png, editLog: wide })).rejects.toThrow(
      /edit log of 1211 bytes exceeds 1000/,
    );
  });

  it('refuses more request assets than maxAssets before the original is decoded', async () => {
    const r = createRenderer({ plugins: defaultPlugins, limits: { maxAssets: 2 } });
    const asset = (i: number) => ({ id: `asset.${i}`, bytes: new Uint8Array(1) });
    // pngHeader has no pixels: an error after the limits would be DECODE_FAILED.
    const noHash = { ...log, source: { id: 'landscape', width: 120, height: 80 } };
    await expect(
      r.render({ original: pngHeader(120, 80), editLog: noHash, assets: [0, 1, 2].map(asset) }),
    ).rejects.toThrow(/^3 assets exceed 2$/);
    await expect(
      codeOf(
        r.render({ original: pngHeader(120, 80), editLog: noHash, assets: [0, 1].map(asset) }),
      ),
    ).resolves.toBe('DECODE_FAILED');
  });

  it('refuses request assets above maxAssetBytes in total', async () => {
    const r = createRenderer({ plugins: defaultPlugins, limits: { maxAssetBytes: 100 } });
    const noHash = { ...log, source: { id: 'landscape', width: 120, height: 80 } };
    const assets = [
      { id: 'asset.a', bytes: new Uint8Array(60) },
      { id: 'asset.b', bytes: new Uint8Array(41) },
    ];
    await expect(
      r.render({ original: pngHeader(120, 80), editLog: noHash, assets }),
    ).rejects.toMatchObject({ name: 'TOO_LARGE', message: 'assets of 101 bytes exceed 100' });
    await expect(
      codeOf(
        r.render({ original: pngHeader(120, 80), editLog: noHash, assets: assets.slice(0, 1) }),
      ),
    ).resolves.toBe('DECODE_FAILED');
  });

  it('defaults to 1000 request assets and 100e6 asset bytes', async () => {
    const noHash = { ...log, source: { id: 'landscape', width: 120, height: 80 } };
    const many = Array.from({ length: 1001 }, (_, i) => ({
      id: `a${i}`,
      bytes: new Uint8Array(0),
    }));
    await expect(
      renderer.render({ original: pngHeader(120, 80), editLog: noHash, assets: many }),
    ).rejects.toThrow(/^1001 assets exceed 1000$/);
    const big = [{ id: 'a', bytes: new Uint8Array(100e6 + 1) }];
    await expect(
      renderer.render({ original: pngHeader(120, 80), editLog: noHash, assets: big }),
    ).rejects.toThrow(/^assets of 100000001 bytes exceed 100000000$/);
  });
});

describe('the original the log was written against', () => {
  it('throws SOURCE_MISMATCH for a wrong hash', async () => {
    const wrong = { ...log, source: { ...log.source, hash: 'a'.repeat(64) } };
    await expect(codeOf(renderer.render({ original: png, editLog: wrong }))).resolves.toBe(
      'SOURCE_MISMATCH',
    );
    const lax = createRenderer({ plugins: defaultPlugins, verifySourceHash: false });
    await expect(lax.render({ original: png, editLog: wrong })).resolves.toMatchObject({
      width: expect.any(Number),
    });
  });

  it('renders a log without a hash', async () => {
    const noHash = { ...log, source: { id: 'landscape', width: 120, height: 80 } };
    await expect(renderer.render({ original: png, editLog: noHash })).resolves.toMatchObject({
      mimeType: 'image/png',
    });
  });

  it('throws SOURCE_MISMATCH for another size', async () => {
    const other = { ...log, source: { id: 'landscape', width: 100, height: 80 } };
    await expect(renderer.render({ original: png, editLog: other })).rejects.toThrow(
      /expects 100x80, the original is 120x80/,
    );
  });

  it('compares an EXIF-rotated original by its decoded size, not its header', async () => {
    const c = golden('codec/jpeg-exif6-to-png');
    const original = image(c.image);
    // The header says 120x80; orientation 6 turns it to 80x120.
    expect(c.log.source).toMatchObject({ width: 80, height: 120 });
    const result = await renderer.render({ original, editLog: c.log, output: c.output });
    expect(result.hash).toBe(c.hash);
    const asHeader = { ...c.log, source: { ...c.log.source, width: 120, height: 80 } };
    await expect(codeOf(renderer.render({ original, editLog: asHeader }))).resolves.toBe(
      'SOURCE_MISMATCH',
    );
  });
});

describe('the edit log', () => {
  it('passes parse errors through with their codes', async () => {
    const cases: [unknown, string][] = [
      [{ ...log, ops: [{ type: 'nope.x', id: '1' }] }, 'UNKNOWN_PLUGIN'],
      [{ ...log, ops: [{ type: 'filter.set', id: '1', preset: 'zzz' }] }, 'INVALID_EDIT_LOG'],
      [{ nope: true }, 'INVALID_EDIT_LOG'],
      [undefined, 'INVALID_REQUEST'],
    ];
    for (const [editLog, code] of cases) {
      await expect(codeOf(renderer.render({ original: png, editLog })), code).resolves.toBe(code);
    }
    await expect(
      codeOf(renderer.render({ original: new Uint8Array([1, 2, 3]), editLog: log })),
    ).resolves.toBe('UNSUPPORTED_FORMAT');
    await expect(
      codeOf(
        renderer.render({
          original: png,
          editLog: log,
          output: { format: 'image/gif' as OutputOptions['format'] },
        }),
      ),
    ).resolves.toBe('INVALID_REQUEST');
  });

  it('upTo excludes an undone step', async () => {
    // The second op is a step the user took back: it stays in the log, after the index.
    const upTo1 = await renderer.render({ original: png, editLog: log, upTo: 1 });
    const firstOnly = await render(
      png,
      { ...log, ops: log.ops.slice(0, 1) },
      {
        output: { format: 'image/png' },
        registry,
        wasm,
      },
    );
    expect(upTo1.hash).toBe(firstOnly.hash);
    const all = await renderer.render({ original: png, editLog: log });
    expect(all.hash).not.toBe(upTo1.hash);
    for (const upTo of [-1, 3, 1.5]) {
      await expect(
        codeOf(renderer.render({ original: png, editLog: log, upTo })),
        String(upTo),
      ).resolves.toBe('INVALID_REQUEST');
    }
  });

  it('enforces pluginOptions with OPTION_VIOLATION', async () => {
    const font = new Uint8Array(readFileSync(join(fixtures, 'assets', 'Roboto-Regular.ttf')));
    const strict = createRenderer({
      plugins: [...defaultPlugins, watermarkPlugin],
      pluginOptions: {
        filter: { presets: ['grayscale'], enforce: true },
        watermark: {
          lock: true,
          defaults: {
            source: { kind: 'text', text: '© ACME', font: 'font.roboto', color: [1, 1, 1, 1] },
          },
        },
      },
      assets: [{ id: 'font.roboto', bytes: font }],
    });
    const send = (ops: unknown[]) => strict.render({ original: png, editLog: { ...log, ops } });
    // A preset outside the list fails at parse time.
    await expect(codeOf(send([{ type: 'filter.set', id: 'a', preset: 'sepia' }]))).resolves.toBe(
      'OPTION_VIOLATION',
    );
    // The locked watermark must be in the final state.
    await expect(send([{ type: 'filter.set', id: 'a', preset: 'grayscale' }])).rejects.toThrow(
      /locked watermark/,
    );
    await expect(
      send([
        { type: 'filter.set', id: 'a', preset: 'grayscale' },
        {
          type: 'watermark.set',
          id: 'w',
          source: { kind: 'text', text: '© ACME', font: 'font.roboto', color: [1, 1, 1, 1] },
          anchor: 'br',
          margin: 16,
          scale: 0.2,
          opacity: 0.6,
          tile: null,
        },
      ]),
    ).resolves.toMatchObject({ mimeType: 'image/png' });
    // An option for a plugin that is not registered is refused at creation.
    expect(() => createRenderer({ plugins: defaultPlugins, pluginOptions: { nope: {} } })).toThrow(
      /not registered/,
    );
  });

  it('embeds the log when asked', async () => {
    const result = await renderer.render({ original: png, editLog: log, embedEditLog: true });
    const { readEmbeddedState } = await import('@sealpixel/core');
    expect(readEmbeddedState(result.bytes, registry)).toMatchObject({ index: 2 });
  });

  it('throws ABORTED for an aborted signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      codeOf(renderer.render({ original: png, editLog: log, signal: controller.signal })),
    ).resolves.toBe('ABORTED');
  });
});
