// Renders every golden with the native `sealpixel` CLI and compares the hashes
// with the ones recorded by the Node runtime. Edit logs are compiled to plans
// with @sealpixel/core + @sealpixel/plugins first, exactly as render() does.
// The large plan goldens run on the CLI and on the Node WASM, on synthetic
// sources generated here.
// Requires `cargo build -p sealpixel-cli --release` and `pnpm build`.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { compile, toCoreOutput, toCoreStages, toPipeline } from '@sealpixel/core';
import { defaultPlugins } from '@sealpixel/plugins';
import { createRenderer } from '@sealpixel/render';
import { defaultRegistry } from '@sealpixel/testing';
import { loadSealpixelWasm } from '@sealpixel/wasm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(root, 'target', 'release', 'sealpixel');
const tmp = mkdtempSync(join(tmpdir(), 'sealpixel-cli-'));
const font = join(root, 'fixtures', 'assets', 'Roboto-Regular.ttf');
const checker = join(root, 'fixtures', 'images', 'rgba-checker-32x32.png');
let failures = 0;
let count = 0;

function check(id, image, plan, output, expected) {
  const planPath = join(tmp, 'plan.json');
  writeFileSync(planPath, JSON.stringify(plan));
  const out = join(tmp, 'out.bin');
  const hash = execFileSync(
    cli,
    [
      'render',
      image,
      planPath,
      out,
      '--output',
      JSON.stringify(output),
      '--asset',
      `font.roboto=${font}`,
      '--asset',
      `sticker.checker=${checker}`,
    ],
    { encoding: 'utf8' },
  ).trim();
  count++;
  if (hash !== expected) {
    failures++;
    console.error(`${id}: cli ${hash} != golden ${expected}`);
  }
}

const goldens = JSON.parse(readFileSync(join(root, 'fixtures', 'goldens.json'), 'utf8'));
for (const c of goldens.cases) {
  const log = defaultRegistry.parseEditLog(c.log);
  const size = { width: log.source.width, height: log.source.height };
  const stages = toPipeline(compile(log, defaultRegistry), defaultRegistry, {
    logical: size,
    actual: size,
    scale: 1,
    mode: 'truth',
  });
  if (stages.some((s) => s.kind !== 'core')) continue; // JS kernels have no CLI path
  const plan = { version: 1, source: size, bufferScale: 1, stages: toCoreStages(stages) };
  check(c.id, fixture(c.image), plan, toCoreOutput(c.output), c.hash);
}

const plans = JSON.parse(readFileSync(join(root, 'fixtures', 'plan-goldens.json'), 'utf8'));
for (const c of plans.cases) check(c.id, fixture(c.image), c.plan, c.output, c.hash);

// The large plan goldens: the CLI decodes the synthetic source from a PNG, the
// Node WASM renders the generated pixels directly.
const wasm = await loadSealpixelWasm();
wasm.assetPut('font.roboto', readFileSync(font));
wasm.assetPut('sticker.checker', readFileSync(checker));
const large = JSON.parse(readFileSync(join(root, 'fixtures', 'large-plan-goldens.json'), 'utf8'));
const sources = new Map();
for (const c of large.cases) {
  const { width, height, pattern } = c.synthetic;
  const key = `${width}x${height}-${pattern}`;
  if (!sources.has(key)) {
    const data = syntheticPixels(width, height, pattern);
    const path = join(tmp, `${key}.png`);
    writeFileSync(path, png(width, height, data));
    const decoded = wasm.decode(readFileSync(path));
    sources.set(key, {
      data,
      path,
      hash: wasm.sha256Hex(data),
      decoded: wasm.sha256Hex(decoded.data),
    });
  }
  const source = sources.get(key);
  if (source.hash !== c.sourceHash || source.decoded !== c.sourceHash) {
    failures++;
    console.error(
      `${c.id}: synthetic source ${source.hash}, decoded ${source.decoded} != golden ${c.sourceHash}`,
    );
    continue;
  }
  check(`${c.id} (cli)`, source.path, c.plan, c.output, c.hash);
  const rendered = wasm.renderRgba({ width, height, data: source.data }, JSON.stringify(c.plan));
  const rgbaHash = wasm.sha256Hex(rendered.data);
  const hash = wasm.sha256Hex(wasm.encode(rendered, JSON.stringify(c.output)));
  count++;
  if (rgbaHash !== c.rgbaHash || hash !== c.hash) {
    failures++;
    console.error(`${c.id} (node wasm): ${rgbaHash}/${hash} != golden ${c.rgbaHash}/${c.hash}`);
  }
}

// The manifest crosses runtimes: @sealpixel/render writes one, the CLI
// verifies it; the CLI writes one, verify() reads it. The TS manifest
// carries the edit log, the plugins and the core's output options, which the
// CLI's strict parser must accept.
{
  const renderer = createRenderer({
    plugins: defaultPlugins,
    assets: [{ id: 'font.roboto', bytes: readFileSync(font) }],
  });
  const c = goldens.cases.find((x) => x.id === 'ops/full-pipeline');
  const original = readFileSync(fixture(c.image));
  const result = await renderer.render({
    original,
    editLog: c.log,
    output: { format: 'image/jpeg', quality: 0.85 },
    embedEditLog: true,
    manifest: true,
  });
  const manifestPath = join(tmp, 'ts.render.json');
  const outputPath = join(tmp, 'ts.jpg');
  writeFileSync(manifestPath, JSON.stringify(result.manifest));
  writeFileSync(outputPath, result.bytes);
  count++;
  try {
    const text = execFileSync(
      cli,
      [
        'verify',
        manifestPath,
        '--source',
        fixture(c.image),
        '--output',
        outputPath,
        '--asset',
        `font.roboto=${font}`,
      ],
      { encoding: 'utf8' },
    );
    if (!text.endsWith('VERIFIED\n') || !text.includes('pixels identical, bytes identical')) {
      failures++;
      console.error(`cli verify of a TS manifest: unexpected report\n${text}`);
    }
  } catch (error) {
    failures++;
    console.error(`cli verify of a TS manifest failed: ${error.stdout ?? ''}${error.stderr ?? ''}`);
  }

  const planPath = join(tmp, 'cli-plan.json');
  const size = { width: 120, height: 80 };
  writeFileSync(planPath, JSON.stringify({ version: 1, source: size, bufferScale: 1, stages: [] }));
  const cliManifestPath = join(tmp, 'cli.render.json');
  execFileSync(cli, [
    'render',
    fixture('landscape-120x80.png'),
    planPath,
    join(tmp, 'cli.png'),
    '--manifest',
    cliManifestPath,
  ]);
  const report = await renderer.verify({
    manifest: JSON.parse(readFileSync(cliManifestPath, 'utf8')),
    original: readFileSync(fixture('landscape-120x80.png')),
  });
  count++;
  if (report.verified || report.checks.editLog.ok || !report.checks.source.ok) {
    failures++;
    console.error(`verify() of a CLI manifest: unexpected report ${JSON.stringify(report.checks)}`);
  }
}

rmSync(tmp, { recursive: true, force: true });
if (failures > 0) {
  console.error(`cli parity: ${failures} of ${count} case(s) differ`);
  process.exit(1);
}
console.log(`cli parity: ${count} case(s) match`);

function fixture(name) {
  return join(root, 'fixtures', 'images', name);
}

/** The generator of crates/sealpixel-core/tests/support/synthetic.rs, pixel for pixel. */
function syntheticPixels(width, height, pattern) {
  if (pattern !== 'opaque' && pattern !== 'alpha') {
    throw new Error(`unknown synthetic pattern ${pattern}`);
  }
  const alpha = [0, 96, 192, 255];
  const data = new Uint8Array(width * height * 4);
  let i = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let n = (Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca77)) >>> 0;
      n = (n ^ (n >>> 15)) >>> 0;
      n = Math.imul(n, 0x2c1b3c6d) >>> 0;
      n = (n ^ (n >>> 12)) >>> 0;
      const gx = Math.floor((x * 255) / Math.max(width - 1, 1));
      const gy = Math.floor((y * 255) / Math.max(height - 1, 1));
      data[i++] = ((x >> 6) ^ (y >> 6)) & 1 ? 255 - gx : gx;
      data[i++] = Math.min(gy + (n & 31), 255);
      data[i++] = n >>> 24;
      data[i++] = pattern === 'alpha' ? alpha[((x >> 5) + (y >> 7)) & 3] : 255;
    }
  }
  return data;
}

/** RGBA8 as a PNG with filter 0 and fast deflate: lossless, which is all the CLI input needs. */
function png(width, height, rgba) {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * stride + 1);
  }
  const chunk = (type, body) => {
    const out = Buffer.alloc(body.length + 12);
    out.writeUInt32BE(body.length, 0);
    out.write(type, 4, 'ascii');
    body.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 1 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
