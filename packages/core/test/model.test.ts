import { loadSealpixelWasm, type RgbaBuffer } from '@sealpixel/wasm';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { compile, toPipeline } from '../src/compile.js';
import { createHistory, current, dispatch, redo, timeTravel, undo } from '../src/history.js';
import { createEditLog, render } from '../src/index.js';
import type { OperationDef, SealpixelPlugin } from '../src/plugin.js';
import { createRegistry } from '../src/registry.js';
import type { EditLog, OperationBase } from '../src/types.js';

// A first-party style plugin targeting the core `color` stage.
interface TintDoc {
  brightness: number;
}
interface TintSetOp extends OperationBase<'test.tint.set'> {
  brightness: number;
}
const tintSet: OperationDef<TintDoc, TintSetOp> = {
  type: 'test.tint.set',
  schema: z.object({
    type: z.literal('test.tint.set'),
    id: z.string(),
    at: z.number().optional(),
    brightness: z.number().min(-1).max(1),
  }),
  reduce: (slice, op) => ({ ...slice, brightness: op.brightness }),
  migrate: (from, op) => (from === 1 ? { ...(op as object), brightness: 0.5 } : op),
};
const tint: SealpixelPlugin<'test.tint', TintDoc> = {
  id: 'test.tint',
  version: 2,
  operations: [tintSet],
  initialDocument: { brightness: 0 },
  stage: { name: 'color', order: 100 },
  toPlan: (slice) => (slice.brightness === 0 ? null : { brightness: slice.brightness }),
  kernel: { kind: 'core' },
};

// A second core plugin sharing the `color` stage: params are merged.
interface SatDoc {
  saturation: number;
}
interface SatSetOp extends OperationBase<'test.sat.set'> {
  saturation: number;
}
const sat: SealpixelPlugin<'test.sat', SatDoc> = {
  id: 'test.sat',
  version: 1,
  operations: [
    {
      type: 'test.sat.set',
      schema: z.object({ type: z.literal('test.sat.set'), id: z.string(), saturation: z.number() }),
      reduce: (slice: SatDoc, op: SatSetOp) => ({ ...slice, saturation: op.saturation }),
    } satisfies OperationDef<SatDoc, SatSetOp>,
  ],
  initialDocument: { saturation: 0 },
  stage: { name: 'color', order: 110 },
  toPlan: (slice) => (slice.saturation === 0 ? null : { saturation: slice.saturation }),
  kernel: { kind: 'core' },
};

// A third-party style JS kernel that inverts RGB, placed between color and crop.
interface InvertDoc {
  on: boolean;
}
interface InvertSetOp extends OperationBase<'acme.invert.set'> {
  on: boolean;
}
let invertCalls = 0;
const invert: SealpixelPlugin<'acme.invert', InvertDoc> = {
  id: 'acme.invert',
  version: 1,
  operations: [
    {
      type: 'acme.invert.set',
      schema: z.object({ type: z.literal('acme.invert.set'), id: z.string(), on: z.boolean() }),
      reduce: (slice: InvertDoc, op: InvertSetOp) => ({ ...slice, on: op.on }),
    } satisfies OperationDef<InvertDoc, InvertSetOp>,
  ],
  initialDocument: { on: false },
  stage: { name: 'acme.invert', order: 150 },
  toPlan: (slice) => (slice.on ? {} : null),
  kernel: {
    kind: 'js',
    run: (img: RgbaBuffer) => {
      invertCalls++;
      const data = new Uint8Array(img.data);
      for (let i = 0; i < data.length; i += 4) {
        data[i] = 255 - (data[i] as number);
        data[i + 1] = 255 - (data[i + 1] as number);
        data[i + 2] = 255 - (data[i + 2] as number);
      }
      return { width: img.width, height: img.height, data };
    },
  },
};

const registry = createRegistry([invert, sat, tint]);
const source = { id: 'src', width: 4, height: 3 };

function logWith(ops: unknown[]): unknown {
  return { version: 1, source, plugins: registry.pluginVersions(), ops };
}

describe('registry', () => {
  it('orders plugins by stage order and exposes versions', () => {
    expect(registry.plugins.map((p) => p.id)).toEqual(['test.tint', 'test.sat', 'acme.invert']);
    expect(registry.pluginVersions()).toEqual({ 'test.tint': 2, 'test.sat': 1, 'acme.invert': 1 });
  });

  it('parses a valid log and rejects unknown plugins, unknown ops and bad params', () => {
    const ok = registry.safeParseEditLog(
      logWith([{ type: 'test.tint.set', id: 'a', brightness: 0.2 }]),
    );
    expect(ok.ok).toBe(true);
    const unknownPlugin = registry.safeParseEditLog(logWith([{ type: 'zzz.op', id: 'a' }]));
    expect(unknownPlugin).toMatchObject({ ok: false, issues: [{ code: 'UNKNOWN_PLUGIN' }] });
    const unknownOp = registry.safeParseEditLog(logWith([{ type: 'test.tint.reset', id: 'a' }]));
    expect(unknownOp).toMatchObject({ ok: false, issues: [{ code: 'UNKNOWN_OPERATION' }] });
    const bad = registry.safeParseEditLog(
      logWith([{ type: 'test.tint.set', id: 'a', brightness: 9 }]),
    );
    expect(bad).toMatchObject({ ok: false, issues: [{ index: 0, code: 'INVALID_EDIT_LOG' }] });
    expect(() => registry.parseEditLog(logWith([{ type: 'zzz.op', id: 'a' }]))).toThrow(
      expect.objectContaining({ name: 'UNKNOWN_PLUGIN' }),
    );
    expect(registry.safeParseEditLog({ version: 2 })).toMatchObject({ ok: false });
  });

  it('migrates ops written by an older plugin version', () => {
    const old = {
      version: 1,
      source,
      plugins: { 'test.tint': 1 },
      ops: [{ type: 'test.tint.set', id: 'a', brightness: 0.1 }],
    };
    const log = registry.parseEditLog(old);
    expect((log.ops[0] as TintSetOp).brightness).toBe(0.5);
    const noMigration = { version: 1, source, plugins: { 'test.sat': 0 }, ops: [] };
    expect(registry.safeParseEditLog(noMigration).ok).toBe(false);
  });

  it('records the current plugin version after a migration', () => {
    const old = {
      version: 1,
      source,
      plugins: { 'test.tint': 1, 'test.sat': 1 },
      ops: [{ type: 'test.tint.set', id: 'a', brightness: 0.1 }],
    };
    const migrated = registry.parseEditLog(old);
    expect(migrated.plugins).toEqual({ 'test.tint': 2, 'test.sat': 1 });
    // A second parse of a migrated log changes nothing.
    expect(registry.parseEditLog(migrated)).toEqual(migrated);
    // An op appended in the current schema is not migrated again.
    const appended = {
      ...migrated,
      ops: [...migrated.ops, { type: 'test.tint.set', id: 'b', brightness: 0.2 }],
    };
    const reparsed = registry.parseEditLog(appended);
    expect(reparsed.ops.map((op) => (op as TintSetOp).brightness)).toEqual([0.5, 0.2]);
  });

  it('rejects duplicate plugin ids', () => {
    expect(() => createRegistry([tint, tint])).toThrow(/registered twice/);
  });
});

describe('history', () => {
  const log = createEditLog(source, registry);
  const opA = { type: 'test.tint.set', id: 'a', brightness: 0.1 } as TintSetOp;
  const opB = { type: 'test.tint.set', id: 'b', brightness: 0.2 } as TintSetOp;
  const opC = { type: 'test.sat.set', id: 'c', saturation: 0.3 } as SatSetOp;

  it('dedupes on id and truncates the redo tail on dispatch', () => {
    let h = createHistory(log);
    h = dispatch(h, opA);
    h = dispatch(h, opB);
    expect(dispatch(h, opA)).toBe(h);
    h = undo(h);
    expect(current(h).ops.map((o) => o.id)).toEqual(['a']);
    h = redo(h);
    expect(current(h).ops.map((o) => o.id)).toEqual(['a', 'b']);
    h = undo(h);
    h = dispatch(h, opC);
    expect(h.log.ops.map((o) => o.id)).toEqual(['a', 'c']);
    expect(timeTravel(h, 99).index).toBe(2);
    expect(timeTravel(h, -1).index).toBe(0);
  });

  it('ignores a non-finite index', () => {
    let h = createHistory(log);
    h = dispatch(h, opA);
    h = dispatch(h, opB);
    expect(timeTravel(h, Number.NaN)).toBe(h);
    expect(timeTravel(h, Number.POSITIVE_INFINITY)).toBe(h);
    expect(createHistory(h.log, Number.NaN).index).toBe(2);
    expect(dispatch(timeTravel(h, Number.NaN), opC).log.ops.map((o) => o.id)).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('compile with upTo equals compile of the prefix', () => {
    let h = createHistory(log);
    for (const op of [opA, opB, opC]) h = dispatch(h, op);
    const full: EditLog = h.log;
    for (let i = 0; i <= full.ops.length; i++) {
      expect(compile(full, registry, i)).toEqual(
        compile({ ...full, ops: full.ops.slice(0, i) }, registry),
      );
    }
  });
});

describe('pipeline', () => {
  it('merges same-name core stages and orders external kernels', () => {
    let h = createHistory(createEditLog(source, registry));
    h = dispatch(h, { type: 'test.tint.set', id: 'a', brightness: 0.1 } as TintSetOp);
    h = dispatch(h, { type: 'test.sat.set', id: 'b', saturation: 0.4 } as SatSetOp);
    h = dispatch(h, { type: 'acme.invert.set', id: 'c', on: true } as InvertSetOp);
    const doc = compile(h.log, registry);
    const stages = toPipeline(doc, registry, {
      logical: source,
      actual: source,
      scale: 1,
      mode: 'truth',
    });
    expect(stages.map((s) => [s.kind, s.name])).toEqual([
      ['core', 'color'],
      ['js', 'acme.invert'],
    ]);
    expect(stages[0]).toMatchObject({ params: { brightness: 0.1, saturation: 0.4 } });
  });

  it('renders through wasm and a JS kernel with byte-stable output', async () => {
    const wasm = await loadSealpixelWasm();
    const data = new Uint8Array(4 * 3 * 4);
    for (let i = 0; i < data.length; i += 4) data.set([10 * i, 200, 50, 255], i);
    const png = wasm.encode({ width: 4, height: 3, data }, '{"format":"png"}');

    let h = createHistory(createEditLog(source, registry));
    h = dispatch(h, { type: 'test.tint.set', id: 'a', brightness: 0.2 } as TintSetOp);
    h = dispatch(h, { type: 'acme.invert.set', id: 'b', on: true } as InvertSetOp);
    invertCalls = 0;
    const a = await render(png, h.log, { output: { format: 'image/png' }, registry, wasm });
    const b = await render(png, h.log, { output: { format: 'image/png' }, registry, wasm });
    expect(invertCalls).toBe(2);
    expect(a.hash).toBe(b.hash);

    // upTo=1 skips the invert op; the result differs from the full render.
    const partial = await render(png, h.log, {
      output: { format: 'image/png' },
      registry,
      wasm,
      upTo: 1,
    });
    expect(partial.hash).not.toBe(a.hash);
    const decoded = wasm.decode(partial.bytes);
    expect(decoded.data[1]).toBeGreaterThan(200);

    // Ops without a registry are refused.
    await expect(
      render(png, h.log, { output: { format: 'image/png' }, wasm }),
    ).rejects.toMatchObject({
      name: 'INVALID_EDIT_LOG',
    });
  });
});
