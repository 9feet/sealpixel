/**
 * Helpers for plugin authors. `describePluginParity` renders cases through
 * `render()` and pins their hashes in a goldens file, so a kernel change is a
 * visible diff and Node/browser/server outputs can be cross-checked.
 * `fuzzPlugin` checks the reducer is total and rendering never throws.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import {
  type AnyPlugin,
  type AssetResolver,
  compile,
  createEditLog,
  createRegistry,
  type EditLog,
  type Operation,
  type RenderOptions,
  render,
} from '@sealpixel/core';
import { defaultPlugins } from '@sealpixel/plugins';
import { loadSealpixelWasm } from '@sealpixel/wasm';
import fc from 'fast-check';

export interface PluginParityCase {
  id: string;
  /** Source image bytes (PNG, JPEG or WebP). */
  image: Uint8Array;
  /** Ops for the plugin under test (and any first-party ops). */
  ops: Operation[];
  output?: RenderOptions['output'];
}

export interface PluginParityOptions {
  plugin: AnyPlugin | AnyPlugin[];
  cases: PluginParityCase[];
  /**
   * Path of the JSON file holding `{ [id]: hash }`. When the file does not
   * exist, the first run creates it and passes. A case missing from an
   * existing file fails.
   */
  goldens: string;
  /** Additional plugins available to the cases. Defaults to the first-party set. */
  basePlugins?: readonly AnyPlugin[];
  assets?: AssetResolver;
  /**
   * Set to true to rewrite the goldens file. Defaults to true when
   * `SEALPIXEL_UPDATE_GOLDENS` is `1` or `true`. Any other value keeps it off.
   */
  update?: boolean;
}

export interface PluginParityResult {
  id: string;
  hash: string;
  expected: string | null;
  ok: boolean;
}

/**
 * Parses every case log as the server does, renders it and compares the hash
 * with the goldens file. Returns all results. Throws when a case log is
 * invalid, and when a hash differs while `update` is off.
 */
export async function checkPluginParity(
  options: PluginParityOptions,
): Promise<PluginParityResult[]> {
  const plugins = Array.isArray(options.plugin) ? options.plugin : [options.plugin];
  const registry = createRegistry([...(options.basePlugins ?? defaultPlugins), ...plugins]);
  const wasm = await loadSealpixelWasm();
  const firstRun = !existsSync(options.goldens);
  const update = options.update ?? (updateFromEnv() || firstRun);
  const stored: Record<string, string> = firstRun
    ? {}
    : JSON.parse(readFileSync(options.goldens, 'utf8'));
  const results: PluginParityResult[] = [];
  for (const c of options.cases) {
    const decoded = wasm.decode(c.image);
    // Parse and validate as the server does, so a golden never pins the
    // render of a log that the server would refuse with 400.
    let log: EditLog;
    try {
      log = registry.parseEditLog({
        ...createEditLog({ id: c.id, width: decoded.width, height: decoded.height }, registry),
        ops: c.ops,
      });
    } catch (error) {
      throw new Error(`plugin parity: case ${c.id}: ${(error as Error).message}`, {
        cause: error,
      });
    }
    const violations = registry.validateDocument(compile(log, registry), log.source);
    if (violations.length > 0) {
      throw new Error(
        `plugin parity: case ${c.id}: ${violations.map((v) => `${v.plugin}: ${v.message}`).join('; ')}`,
      );
    }
    const out = await render(c.image, log, {
      output: c.output ?? { format: 'image/png' },
      registry,
      wasm,
      ...(options.assets ? { assets: options.assets } : {}),
    });
    const expected = stored[c.id] ?? null;
    results.push({ id: c.id, hash: out.hash, expected, ok: expected === out.hash });
    if (update) stored[c.id] = out.hash;
  }
  if (update) {
    const next = `${JSON.stringify(stored, null, 2)}\n`;
    if (!existsSync(options.goldens) || readFileSync(options.goldens, 'utf8') !== next)
      writeFileSync(options.goldens, next);
    return results.map((r) => ({ ...r, expected: r.hash, ok: true }));
  }
  const failures = results.filter((r) => !r.ok);
  if (failures.length > 0) {
    throw new Error(
      `plugin parity: ${failures.length} case(s) differ:\n${failures.map((f) => `  ${f.id}: expected ${f.expected ?? '(missing, run with SEALPIXEL_UPDATE_GOLDENS=1)'} got ${f.hash}`).join('\n')}`,
    );
  }
  return results;
}

/** Only `1` and `true` switch the update on, so `0` or an empty value in CI cannot rewrite goldens. */
function updateFromEnv(): boolean {
  const value = process.env['SEALPIXEL_UPDATE_GOLDENS'];
  return value === '1' || value === 'true';
}

export interface FuzzPluginOptions {
  plugin: AnyPlugin;
  /** Generates valid ops for the plugin. */
  ops: fc.Arbitrary<Operation>;
  image: Uint8Array;
  basePlugins?: readonly AnyPlugin[];
  assets?: AssetResolver;
  runs?: number;
  maxOps?: number;
}

/**
 * Properties: parse round-trip, reducer totality, render never throws, render
 * is idempotent, `upTo` equals the sliced log.
 */
export async function fuzzPlugin(options: FuzzPluginOptions): Promise<void> {
  const registry = createRegistry([...(options.basePlugins ?? defaultPlugins), options.plugin]);
  const wasm = await loadSealpixelWasm();
  const decoded = wasm.decode(options.image);
  const source = { id: 'fuzz', width: decoded.width, height: decoded.height };
  const logs = fc
    .uniqueArray(options.ops, { maxLength: options.maxOps ?? 6, selector: (op) => op.id })
    .map((ops): EditLog => ({ ...createEditLog(source, registry), ops }));
  const renderOptions = {
    output: { format: 'image/png' as const },
    registry,
    wasm,
    ...(options.assets ? { assets: options.assets } : {}),
  };
  await fc.assert(
    fc.asyncProperty(logs, async (log) => {
      const parsed = registry.parseEditLog(JSON.parse(JSON.stringify(log)));
      if (parsed.ops.length !== log.ops.length) throw new Error('round trip changed the op count');
      const a = await render(options.image, log, renderOptions);
      const b = await render(options.image, log, renderOptions);
      if (a.hash !== b.hash) throw new Error('render is not idempotent');
      const i = Math.floor(log.ops.length / 2);
      const sliced = await render(
        options.image,
        { ...log, ops: log.ops.slice(0, i) },
        renderOptions,
      );
      const upTo = await render(options.image, log, { ...renderOptions, upTo: i });
      if (sliced.hash !== upTo.hash) throw new Error('upTo differs from the sliced log');
    }),
    { numRuns: options.runs ?? Number(process.env['FUZZ_RUNS'] ?? 25) },
  );
}
