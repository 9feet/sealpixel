import { loadSealpixelWasm } from '@sealpixel/wasm';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  createEditLog,
  createHistory,
  createRegistry,
  dispatch,
  readEmbeddedEditLog,
  readEmbeddedState,
  render,
} from '../src/index.js';
import type { OperationBase, OutputFormat } from '../src/types.js';

interface NoteOp extends OperationBase<'note.set'> {
  text: string;
}
const registry = createRegistry([
  {
    id: 'note',
    version: 1,
    operations: [
      {
        type: 'note.set',
        schema: z.object({ type: z.literal('note.set'), id: z.string(), text: z.string() }),
        reduce: (slice: { text: string }, op: NoteOp) => ({ text: op.text }),
      },
    ],
    initialDocument: { text: '' },
    stage: { name: 'note', order: 50 },
    toPlan: () => null,
    kernel: { kind: 'core' },
  },
]);

describe('embedded edit log', () => {
  it('round-trips through PNG, JPEG and WebP without changing pixels', async () => {
    const wasm = await loadSealpixelWasm();
    const data = new Uint8Array(6 * 4 * 4);
    for (let i = 0; i < data.length; i += 4)
      data.set([i * 3, 200 - i, 77, i % 8 === 0 ? 100 : 255], i);
    const png = wasm.encode({ width: 6, height: 4, data }, '{"format":"png"}');
    let h = createHistory(createEditLog({ id: 'src', width: 6, height: 4 }, registry));
    h = dispatch(h, { type: 'note.set', id: 'a', text: 'Ünïcode <&> "quotes"' } as NoteOp);
    h = dispatch(h, { type: 'note.set', id: 'b', text: 'second' } as NoteOp);

    for (const format of ['image/png', 'image/jpeg', 'image/webp'] as OutputFormat[]) {
      const plain = await render(png, h.log, { output: { format }, registry, wasm });
      const withLog = await render(png, h.log, {
        output: { format },
        registry,
        wasm,
        embedEditLog: true,
        upTo: 1,
      });
      expect(withLog.hash).not.toBe(plain.hash);
      expect(readEmbeddedEditLog(plain.bytes)).toBeNull();
      const state = readEmbeddedState(withLog.bytes, registry);
      if (!state) throw new Error('embedded state missing');
      expect(state.index).toBe(1);
      expect(state.log.ops).toHaveLength(2);
      expect((state.log.ops[0] as NoteOp).text).toBe('Ünïcode <&> "quotes"');
      const pa = wasm.decode(plain.bytes);
      const pb = wasm.decode(withLog.bytes);
      expect(wasm.sha256Hex(pb.data)).toBe(wasm.sha256Hex(pa.data));
    }
  });

  it('rejects unknown containers and invalid embedded logs', () => {
    expect(() => readEmbeddedEditLog(new Uint8Array([1, 2, 3]))).toThrow(
      expect.objectContaining({ name: 'UNSUPPORTED_FORMAT' }),
    );
  });
});
