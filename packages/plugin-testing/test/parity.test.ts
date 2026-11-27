import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { OperationBase, RgbaBuffer } from '@sealpixel/core';
import { defineOperation, definePlugin } from '@sealpixel/plugin-sdk';
import { loadSealpixelWasm } from '@sealpixel/wasm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { checkPluginParity, type PluginParityCase } from '../src/index.js';

interface Doc {
  amount: number;
}
interface SetOp extends OperationBase<'test.darken.set'> {
  amount: number;
}

declare module '@sealpixel/core' {
  interface OperationRegistry {
    'test.darken.set': SetOp;
  }
  interface DocumentRegistry {
    'test.darken': Doc;
  }
}

const plugin = definePlugin({
  id: 'test.darken',
  version: 1,
  operations: [
    defineOperation<Doc, SetOp>({
      type: 'test.darken.set',
      schema: z
        .object({
          type: z.literal('test.darken.set'),
          id: z.string().min(1),
          at: z.number().optional(),
          amount: z.number().min(0).max(1),
        })
        .strict(),
      reduce: (_slice, op) => ({ amount: op.amount }),
    }),
  ],
  initialDocument: { amount: 0 } as Doc,
  stage: { name: 'test.darken', order: 150 },
  toPlan: (doc) => (doc.amount === 0 ? null : { amount: doc.amount }),
  kernel: {
    kind: 'js',
    run: (image: RgbaBuffer, params) => {
      const k = Math.floor((1 - ((params as { amount: number }).amount ?? 0)) * 256);
      const data = new Uint8Array(image.data);
      for (let i = 0; i < data.length; i += 4) {
        data[i] = ((data[i] as number) * k) >> 8;
        data[i + 1] = ((data[i + 1] as number) * k) >> 8;
        data[i + 2] = ((data[i + 2] as number) * k) >> 8;
      }
      return { width: image.width, height: image.height, data };
    },
  },
  options: {
    schema: z.object({ maxAmount: z.number() }).strict(),
    defaults: { maxAmount: 1 },
  },
  validateDocument: (slice, { options }) =>
    slice.amount > (options as { maxAmount: number }).maxAmount ? 'amount too high' : null,
});

let image: Uint8Array;
let dir: string;
let goldens: string;
const savedEnv = process.env['SEALPIXEL_UPDATE_GOLDENS'];

beforeEach(async () => {
  const wasm = await loadSealpixelWasm();
  const data = new Uint8Array(8 * 6 * 4);
  for (let i = 0; i < data.length; i += 4) data.set([(i * 3) & 255, (i * 7) & 255, 90, 255], i);
  image = wasm.encode({ width: 8, height: 6, data }, '{"format":"png"}');
  dir = mkdtempSync(join(tmpdir(), 'sealpixel-plugin-testing-'));
  goldens = join(dir, 'goldens.json');
  delete process.env['SEALPIXEL_UPDATE_GOLDENS'];
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  if (savedEnv === undefined) delete process.env['SEALPIXEL_UPDATE_GOLDENS'];
  else process.env['SEALPIXEL_UPDATE_GOLDENS'] = savedEnv;
});

function darken(amount: number, type = 'test.darken.set'): PluginParityCase {
  return { id: `amount-${amount}`, image, ops: [{ type, id: 'a', amount } as unknown as SetOp] };
}

describe('checkPluginParity', () => {
  it('creates the goldens file on the first run and checks against it afterwards', async () => {
    const first = await checkPluginParity({ plugin, goldens, cases: [darken(0.5)] });
    expect(first.every((r) => r.ok)).toBe(true);
    expect(existsSync(goldens)).toBe(true);
    const stored = JSON.parse(readFileSync(goldens, 'utf8'));
    expect(stored['amount-0.5']).toBe(first[0]?.hash);
    await expect(checkPluginParity({ plugin, goldens, cases: [darken(0.5)] })).resolves.toEqual(
      first,
    );
  });

  it('still fails for a case that an existing goldens file does not hold', async () => {
    writeFileSync(goldens, '{}\n');
    await expect(checkPluginParity({ plugin, goldens, cases: [darken(0.5)] })).rejects.toThrow(
      /missing/,
    );
  });

  it.each(['0', '', 'false', 'no'])(
    'does not rewrite goldens when SEALPIXEL_UPDATE_GOLDENS=%j',
    async (value) => {
      writeFileSync(goldens, `${JSON.stringify({ 'amount-0.5': 'stale' })}\n`);
      process.env['SEALPIXEL_UPDATE_GOLDENS'] = value;
      await expect(checkPluginParity({ plugin, goldens, cases: [darken(0.5)] })).rejects.toThrow(
        /differ/,
      );
      expect(JSON.parse(readFileSync(goldens, 'utf8'))['amount-0.5']).toBe('stale');
    },
  );

  it.each(['1', 'true'])('rewrites goldens when SEALPIXEL_UPDATE_GOLDENS=%j', async (value) => {
    writeFileSync(goldens, `${JSON.stringify({ 'amount-0.5': 'stale' })}\n`);
    process.env['SEALPIXEL_UPDATE_GOLDENS'] = value;
    const [result] = await checkPluginParity({ plugin, goldens, cases: [darken(0.5)] });
    expect(JSON.parse(readFileSync(goldens, 'utf8'))['amount-0.5']).toBe(result?.hash);
  });

  it('rejects an op of an unknown type instead of pinning an unedited render', async () => {
    await expect(
      checkPluginParity({ plugin, goldens, cases: [darken(0.5, 'test.darken.sett')] }),
    ).rejects.toThrow(/unknown operation/);
    expect(existsSync(goldens)).toBe(false);
  });

  it('rejects an op that fails its schema', async () => {
    await expect(checkPluginParity({ plugin, goldens, cases: [darken(2)] })).rejects.toThrow(
      /"test\.darken\.set": amount/,
    );
    expect(existsSync(goldens)).toBe(false);
  });

  it('rejects a document that breaks the plugin options', async () => {
    await expect(
      checkPluginParity({
        plugin: plugin.configure({ maxAmount: 0.4 }),
        goldens,
        cases: [darken(0.5)],
      }),
    ).rejects.toThrow(/amount too high/);
    expect(existsSync(goldens)).toBe(false);
  });
});
