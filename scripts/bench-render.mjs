// Times @sealpixel/render (Node WASM) and the native CLI on the demo samples,
// with one edit log per operation and the full demo pipeline. Prints the
// median of decode, render and encode per case as a Markdown table.
// Not part of CI. Requires `pnpm build` and, for the CLI columns,
// `cargo build -p sealpixel-cli --release`.
//
//   node scripts/bench-render.mjs [--runs 3] [--cases a,b] [--samples a,b]
//                                 [--format jpeg|png|webp] [--no-cli] [--no-wasm]
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { compile, createRegistry, toCoreOutput, toCoreStages, toPipeline } from '@sealpixel/core';
import { allPlugins } from '@sealpixel/plugins';
import { createRenderer } from '@sealpixel/render';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(root, 'target', 'release', 'sealpixel');
const demo = join(root, 'apps', 'demo');

const CHECKER = {
  id: 'sticker.checker',
  hash: 'd0d40a599602d58bd993c72baa6e843df236f76a96821688d4ae59ad50462a5d',
};
const label = (extra) => ({
  kind: 'text',
  rect: { x: 0.05, y: 0.75, width: 0.9, height: 0.2 },
  text: 'Sealpixel 1.0',
  font: 'font.roboto',
  size: 200,
  color: [1, 1, 1, 1],
  background: [0, 0, 0, 0.6],
  padding: 24,
  ...extra,
});
const plate = { kind: 'rect', rect: { x: 0.4, y: 0.45, width: 0.2, height: 0.1 } };

/** Ops per case, in normalised coordinates, so one log fits every sample. */
const CASES = {
  identity: [],
  finetune: [
    { type: 'finetune.set', id: 'a', params: { exposure: 0.2, contrast: 0.15, saturation: 0.1 } },
  ],
  filter: [{ type: 'filter.set', id: 'a', preset: 'vintage', strength: 0.7 }],
  clarity: [{ type: 'finetune.set', id: 'a', params: { clarity: 0.3 } }],
  vignette: [{ type: 'finetune.set', id: 'a', params: { vignette: 0.4 } }],
  'crop-rotated': [
    {
      type: 'crop.set',
      id: 'a',
      rotation: 0.12,
      rect: { x: 0.08, y: 0.08, width: 0.84, height: 0.84 },
    },
  ],
  pixelate: [{ type: 'redact.add', id: 'a', region: plate, mode: 'pixelate', amount: 24 }],
  blur: [{ type: 'redact.add', id: 'a', region: plate, mode: 'blur', amount: 24 }],
  'pixelate-feather': [
    { type: 'redact.add', id: 'a', region: plate, mode: 'pixelate', amount: 24, feather: 64 },
  ],
  mosaic: [{ type: 'redact.add', id: 'a', region: plate, mode: 'mosaic', amount: 24 }],
  'mosaic-feather': [
    { type: 'redact.add', id: 'a', region: plate, mode: 'mosaic', amount: 24, feather: 64 },
  ],
  text: [{ type: 'annotate.add', id: 'a', shape: label() }],
  'text-rotated': [
    {
      type: 'annotate.add',
      id: 'a',
      shape: label({ rect: { x: 0.1, y: 0.3, width: 0.8, height: 0.3 }, rotation: 0.35 }),
    },
  ],
  sticker: [
    {
      type: 'sticker.add',
      id: 'a',
      asset: CHECKER.id,
      rect: { x: 0.35, y: 0.2, width: 0.3, height: 0.45 },
    },
    { type: 'sticker.update', id: 'b', itemId: 'a', rotation: 0.4, opacity: 0.7 },
  ],
  frame: [
    {
      type: 'frame.set',
      id: 'a',
      style: 'polaroid',
      thickness: 40,
      radius: 20,
      color: [0.95, 0.95, 0.9, 1],
    },
  ],
  resize: [{ type: 'resize.set', id: 'a', width: 2048 }],
  'full-demo': [
    {
      type: 'finetune.set',
      id: 'a',
      params: { exposure: 0.2, contrast: 0.15, saturation: 0.1, clarity: 0.3, vignette: 0.4 },
    },
    { type: 'filter.set', id: 'b', preset: 'vintage', strength: 0.7 },
    {
      type: 'crop.set',
      id: 'c',
      rotation: 0.12,
      rect: { x: 0.08, y: 0.08, width: 0.84, height: 0.84 },
    },
    { type: 'redact.add', id: 'd', region: plate, mode: 'pixelate', amount: 24 },
    { type: 'annotate.add', id: 'e', shape: label() },
  ],
};
const FORMATS = {
  jpeg: { format: 'image/jpeg', quality: 0.9 },
  png: { format: 'image/png' },
  webp: { format: 'image/webp' },
};

const { values: args } = parseArgs({
  options: {
    runs: { type: 'string', default: '3' },
    cases: { type: 'string' },
    samples: { type: 'string', default: 'street' },
    format: { type: 'string', default: 'jpeg' },
    'no-cli': { type: 'boolean', default: false },
    'no-wasm': { type: 'boolean', default: false },
  },
});
const runs = Number(args.runs);
if (!Number.isInteger(runs) || runs < 1) fail(`--runs must be a positive integer`);
const output = FORMATS[args.format] ?? fail(`--format must be one of ${Object.keys(FORMATS)}`);
const caseIds = pick(args.cases, Object.keys(CASES), 'case');
const manifest = JSON.parse(readFileSync(join(demo, 'sample-images.json'), 'utf8'));
const sampleIds = pick(
  args.samples,
  manifest.images.map((i) => i.id),
  'sample',
);
const useCli = !args['no-cli'];
const useWasm = !args['no-wasm'];
if (useCli && !existsSync(cli)) fail(`${cli} is missing: cargo build -p sealpixel-cli --release`);

// Downloads the samples that are missing and verifies every file's sha256.
execFileSync(process.execPath, [join(demo, 'scripts', 'fetch-sample-images.mjs')], {
  stdio: ['ignore', 'ignore', 'inherit'],
});

const font = join(root, 'fixtures', 'assets', 'Roboto-Regular.ttf');
const checker = join(root, 'fixtures', 'images', 'rgba-checker-32x32.png');
const registry = createRegistry(allPlugins);
const plugins = Object.fromEntries(allPlugins.map((p) => [p.id, p.version]));
const renderer = createRenderer({
  plugins: allPlugins,
  assets: [
    { id: 'font.roboto', bytes: new Uint8Array(readFileSync(font)) },
    { id: CHECKER.id, bytes: new Uint8Array(readFileSync(checker)) },
  ],
  limits: { maxMegapixels: 100 },
});
const tmp = mkdtempSync(join(tmpdir(), 'sealpixel-bench-'));

const rows = [];
for (const sampleId of sampleIds) {
  const sample = manifest.images.find((i) => i.id === sampleId);
  const path = join(demo, manifest.dir, sample.file);
  const original = new Uint8Array(readFileSync(path));
  const sha256 = sample.sha256;
  for (const caseId of caseIds) {
    const log = {
      version: 1,
      source: { id: sample.id, width: sample.width, height: sample.height, hash: sha256 },
      plugins,
      assets: [CHECKER],
      ops: CASES[caseId],
    };
    const row = { caseId, sample, wasm: null, cli: null, wasmHash: null, cliHash: null };
    if (useWasm) {
      // V8 runs WASM in its baseline tier first and optimises hot functions
      // later, so the first render of a kernel is slower. One untimed render
      // per case, on the first sample, keeps that out of the medians.
      if (sampleId === sampleIds[0]) await renderer.render({ original, editLog: log, output });
      const times = [];
      for (let i = 0; i < runs; i++) {
        const result = await renderer.render({ original, editLog: log, output });
        times.push(result.timings);
        row.wasmHash = result.hash;
      }
      row.wasm = medians(times);
    }
    if (useCli) {
      const size = { width: sample.width, height: sample.height };
      const stages = toPipeline(compile(registry.parseEditLog(log), registry), registry, {
        logical: size,
        actual: size,
        scale: 1,
        mode: 'truth',
      });
      const planPath = join(tmp, 'plan.json');
      writeFileSync(
        planPath,
        JSON.stringify({ version: 1, source: size, bufferScale: 1, stages: toCoreStages(stages) }),
      );
      const times = [];
      for (let i = 0; i < runs; i++) {
        const { hash, timings } = runCli(path, planPath, join(tmp, 'out.bin'));
        times.push(timings);
        row.cliHash = hash;
      }
      row.cli = medians(times);
    }
    rows.push(row);
    console.error(`${sample.id} ${caseId}: done`);
  }
}
rmSync(tmp, { recursive: true, force: true });

const ms = (v) => (v === undefined ? '' : Math.round(v).toString());
const header = ['Case', 'Sample'];
if (useWasm) header.push('WASM decode', 'WASM render', 'WASM encode');
if (useCli) header.push('CLI decode', 'CLI render', 'CLI encode');
if (useWasm && useCli) header.push('Render WASM/CLI', 'Same bytes');
const lines = [
  `Median of ${runs} run(s) in ms. ${cpus()[0]?.model ?? 'unknown CPU'}, Node ${process.version}, output ${args.format}.`,
  '',
  `| ${header.join(' | ')} |`,
  `| ${header.map((_, i) => (i < 2 ? '---' : '---:')).join(' | ')} |`,
];
for (const r of rows) {
  const mp = ((r.sample.width * r.sample.height) / 1e6).toFixed(0);
  const cells = [r.caseId, `${r.sample.id} (${mp} MP)`];
  if (r.wasm) cells.push(ms(r.wasm.decode), ms(r.wasm.render), ms(r.wasm.encode));
  if (r.cli) cells.push(ms(r.cli.decode), ms(r.cli.render), ms(r.cli.encode));
  if (r.wasm && r.cli) {
    cells.push(
      r.cli.render > 0 ? `${(r.wasm.render / r.cli.render).toFixed(1)}×` : '',
      r.wasmHash === r.cliHash ? 'yes' : '**no**',
    );
  }
  lines.push(`| ${cells.join(' | ')} |`);
}
console.log(lines.join('\n'));
if (rows.some((r) => r.wasm && r.cli && r.wasmHash !== r.cliHash)) {
  console.error('bench: the WASM and the CLI wrote different bytes for at least one case');
  process.exit(1);
}

function runCli(src, planPath, out) {
  const result = spawnSync(
    cli,
    [
      'render',
      src,
      planPath,
      out,
      '--output',
      JSON.stringify(toCoreOutput(output)),
      '--asset',
      `font.roboto=${font}`,
      '--asset',
      `${CHECKER.id}=${checker}`,
      '--timings',
    ],
    { encoding: 'utf8' },
  );
  if (result.status !== 0) fail(`the CLI failed: ${result.stderr || result.error}`);
  return { hash: result.stdout.trim(), timings: JSON.parse(result.stderr) };
}

function medians(list) {
  const out = {};
  for (const key of ['decode', 'render', 'encode']) {
    const sorted = list.map((t) => t[key]).sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    out[key] = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return out;
}

function pick(value, all, what) {
  if (value === undefined || value === 'all') return all;
  const ids = value.split(',').map((s) => s.trim());
  for (const id of ids) if (!all.includes(id)) fail(`unknown ${what} "${id}": ${all.join(', ')}`);
  return ids;
}

function fail(message) {
  console.error(`bench: ${message}`);
  process.exit(2);
}
