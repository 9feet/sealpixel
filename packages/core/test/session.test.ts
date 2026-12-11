import type { RgbaBuffer } from '@sealpixel/wasm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { webCryptoSha256 } from '../src/assets.js';
import { SealpixelError } from '../src/errors.js';
import type { Geometry } from '../src/plan.js';
import type { OperationDef, SealpixelPlugin } from '../src/plugin.js';
import type { Renderer } from '../src/renderer.js';
import type { LoadedSource, RenderRequest } from '../src/renderer-core.js';
import { createEditorSession, type EditorSession, type SessionOptions } from '../src/session.js';
import type { EditLog, OperationBase, SourceDescriptor } from '../src/types.js';

interface NoteDoc {
  text: string;
}
interface NoteSetOp extends OperationBase<'test.note.set'> {
  text: string;
}
const noteSet: OperationDef<NoteDoc, NoteSetOp> = {
  type: 'test.note.set',
  schema: z.object({ type: z.literal('test.note.set'), id: z.string(), text: z.string() }),
  reduce: (slice, op) => ({ ...slice, text: op.text }),
};
const note: SealpixelPlugin<'test.note', NoteDoc> = {
  id: 'test.note',
  version: 1,
  operations: [noteSet],
  initialDocument: { text: '' },
  stage: { name: 'color', order: 100 },
  toPlan: () => null,
  kernel: { kind: 'core' },
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** An image for the fake renderer: `img:<name>:<width>x<height>`. */
function image(name: string, width = 4, height = 3): Uint8Array {
  return encoder.encode(`img:${name}:${width}x${height}`);
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve = () => {};
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

/**
 * A renderer that decodes `img:<name>:<w>x<h>` and remembers which image it
 * holds. A render reports both the log's source and the pixels it used, so a
 * test can see when the two describe different images.
 */
class FakeRenderer implements Renderer {
  holds: string | null = null;
  /** Loads wait for this gate when set, so a test can overlap them. */
  gates = new Map<string, Promise<void>>();
  /** Renders reject with `ABORTED` when set, as a renderer that its host disposed does. */
  abortRenders = false;
  renders = 0;

  async init() {
    return { coreVersion: 'fake', plugins: {} };
  }

  async load(bytes: Uint8Array, id: string): Promise<LoadedSource> {
    const match = /^img:([a-z]+):(\d+)x(\d+)$/.exec(decoder.decode(bytes));
    if (!match) throw new SealpixelError('DECODE_FAILED', 'not a fake image');
    const [, name, w, h] = match as unknown as [string, string, string, string];
    await this.gates.get(name);
    const width = Number(w);
    const height = Number(h);
    const descriptor: SourceDescriptor = { id, width, height, hash: await webCryptoSha256(bytes) };
    this.holds = name;
    return { descriptor, resident: true, workingCopy: { width, height, data: new Uint8Array(0) } };
  }

  async loadWorkingCopy(): Promise<LoadedSource> {
    throw new Error('not used');
  }

  async loadWorkingCopyEncoded(): Promise<LoadedSource> {
    throw new Error('not used');
  }

  async render(req: RenderRequest): Promise<RgbaBuffer> {
    this.renders++;
    if (this.abortRenders) throw new SealpixelError('ABORTED', 'renderer disposed');
    return {
      width: 1,
      height: 1,
      data: encoder.encode(`log=${req.log.source.id} pixels=${this.holds}`),
    };
  }

  async export(): Promise<never> {
    throw new Error('not used');
  }

  async geometry(req: { log: EditLog }): Promise<Geometry> {
    const size = { width: req.log.source.width, height: req.log.source.height };
    return { logicalOut: size, actualOut: size } as unknown as Geometry;
  }

  async unload() {
    this.holds = null;
  }

  async putAsset() {}

  dispose() {}
}

const sessions: EditorSession[] = [];

function make(extra: Partial<SessionOptions> = {}) {
  const renderer = new FakeRenderer();
  const session = createEditorSession({
    plugins: [note],
    renderer,
    preview: { debounceMs: 1 },
    ...extra,
  });
  sessions.push(session);
  return { session, renderer };
}

async function previewText(session: EditorSession): Promise<string> {
  return decoder.decode((await session.renderPreview()).image.data);
}

/** Resolves to `idle`, or to `hang` when `whenIdle` does not settle in time. */
function idleOrHang(session: EditorSession): Promise<string> {
  return Promise.race([
    session.whenIdle().then(() => 'idle'),
    new Promise<string>((resolve) => setTimeout(() => resolve('hang'), 200)),
  ]);
}

afterEach(() => {
  for (const s of sessions.splice(0)) s.dispose();
  vi.unstubAllGlobals();
});

describe('EditorSession load', () => {
  it('keeps the renderer on the old image when the saved log belongs to another', async () => {
    const { session, renderer } = make();
    await session.load(image('a'), { id: 'a' });
    session.dispatch({ type: 'test.note.set', id: '1', text: 'on a' } as NoteSetOp);
    const saved = session.getEditLog();

    // The log of `a` carries its hash, so it cannot resume on `b`.
    await expect(session.load(image('b'), { id: 'b', editLog: saved })).rejects.toMatchObject({
      name: 'SOURCE_MISMATCH',
    });
    expect(session.getState()).toMatchObject({ status: 'ready', source: { id: 'a' } });
    expect(renderer.holds).toBe('a');
    expect(await previewText(session)).toBe('log=a pixels=a');
  });

  it('restores the old image when the saved log has other dimensions', async () => {
    const { session, renderer } = make();
    await session.load(image('a'), { id: 'a' });
    const saved = session.getEditLog();
    const { hash: _hash, ...source } = saved.log.source;

    // Without a hash only the decoded dimensions show the mismatch.
    const hashless = { ...saved, log: { ...saved.log, source } };
    await expect(
      session.load(image('b', 8, 6), { id: 'b', editLog: hashless }),
    ).rejects.toMatchObject({ name: 'SOURCE_MISMATCH' });
    expect(session.getState()).toMatchObject({ status: 'ready', source: { id: 'a' } });
    expect(renderer.holds).toBe('a');
    expect(await previewText(session)).toBe('log=a pixels=a');
  });

  it('restores the image in the state, not a failed one, after a later mismatch', async () => {
    const { session, renderer } = make();
    await session.load(image('a'), { id: 'a' });
    const saved = session.getEditLog();
    const { hash: _hash, ...source } = saved.log.source;

    await expect(session.load(encoder.encode('broken'))).rejects.toMatchObject({
      name: 'DECODE_FAILED',
    });
    expect(session.getState()).toMatchObject({ status: 'ready', source: { id: 'a' } });

    // This load switches the renderer to `c` and then fails, so the session
    // restores the image it committed. That is still `a`.
    const hashless = { ...saved, log: { ...saved.log, source } };
    await expect(
      session.load(image('c', 8, 6), { id: 'c', editLog: hashless }),
    ).rejects.toMatchObject({ name: 'SOURCE_MISMATCH' });
    expect(session.getState()).toMatchObject({ status: 'ready', source: { id: 'a' } });
    expect(renderer.holds).toBe('a');
    expect(await previewText(session)).toBe('log=a pixels=a');
  });

  it('ends on the image of the last load when loads overlap', async () => {
    const { session, renderer } = make();
    const gateA = deferred();
    renderer.gates.set('a', gateA.promise);

    const first = session.load(image('a'), { id: 'a' });
    const second = session.load(image('b'), { id: 'b' });
    // `b` must not overtake `a` in the renderer: `a` finishes last here.
    gateA.resolve();
    await expect(first).rejects.toMatchObject({ name: 'ABORTED' });
    await expect(second).resolves.toMatchObject({ id: 'b' });

    expect(session.getState()).toMatchObject({ status: 'ready', source: { id: 'b' } });
    expect(renderer.holds).toBe('b');
    expect(await previewText(session)).toBe('log=b pixels=b');
  });

  it('keeps the old image when a newer load fails while an older one is in the renderer', async () => {
    const { session, renderer } = make();
    await session.load(image('p'), { id: 'p' });
    const gateA = deferred();
    renderer.gates.set('a', gateA.promise);

    const first = session.load(image('a'), { id: 'a' });
    const second = session.load(encoder.encode('broken'), { id: 'broken' });
    gateA.resolve();
    await expect(first).rejects.toMatchObject({ name: 'ABORTED' });
    await expect(second).rejects.toMatchObject({ name: 'DECODE_FAILED' });

    expect(session.getState()).toMatchObject({ status: 'ready', source: { id: 'p' } });
    expect(renderer.holds).toBe('p');
    expect(await previewText(session)).toBe('log=p pixels=p');
  });
});

describe('EditorSession load failures', () => {
  it('shows the previous image again after a failed load and keeps the error', async () => {
    const { session } = make();
    await session.load(image('a'), { id: 'a' });
    await session.whenIdle();
    expect(session.getState().preview).not.toBeNull();

    await expect(session.load(encoder.encode('broken'))).rejects.toMatchObject({
      name: 'DECODE_FAILED',
    });
    expect(await idleOrHang(session)).toBe('idle');
    const state = session.getState();
    expect(state).toMatchObject({ status: 'ready', source: { id: 'a' } });
    expect(state.preview).not.toBeNull();
    expect(decoder.decode(state.preview?.image.data)).toBe('log=a pixels=a');
    expect(state.error).toMatchObject({ name: 'DECODE_FAILED' });
  });

  it('checks the size of a Blob before it reads the Blob', async () => {
    const { session } = make({ limits: { maxClientBytes: 4 } });
    const blob = new Blob([image('a') as BlobPart]);
    const read = vi.spyOn(blob, 'arrayBuffer');
    await expect(session.load(blob)).rejects.toMatchObject({ name: 'TOO_LARGE' });
    expect(read).not.toHaveBeenCalled();
  });

  it('takes the source id from a URL without its query and fragment', async () => {
    vi.stubGlobal('fetch', async () => new Response(image('a') as BlobPart));
    const { session } = make();
    await session.load('https://example.com/photos/cat.png?v=1.2#top');
    expect(session.getState().source?.id).toBe('cat');
    await session.load('https://example.com/photos/dog?sig=abc');
    expect(session.getState().source?.id).toBe('dog');
  });
});

describe('EditorSession preview transform', () => {
  it('gives back the transform that was set', () => {
    const { session } = make();
    expect(session.getPreviewTransform()).toBeNull();
    const transform = (log: EditLog) => log;
    session.setPreviewTransform(transform);
    expect(session.getPreviewTransform()).toBe(transform);
    session.setPreviewTransform(null);
    expect(session.getPreviewTransform()).toBeNull();
  });
});

describe('EditorSession dispose', () => {
  it('settles a pending whenIdle', async () => {
    const { session } = make({ preview: { debounceMs: 50 } });
    await session.load(image('a'), { id: 'a' });
    session.dispatch({ type: 'test.note.set', id: '1', text: 'one' } as NoteSetOp);
    const idle = idleOrHang(session);
    session.dispose();
    expect(await idle).toBe('idle');
  });

  it('fails later calls with a clear error and does not reach the renderer', async () => {
    const { session, renderer } = make();
    await session.load(image('a'), { id: 'a' });
    await session.whenIdle();
    session.dispose();
    const renders = renderer.renders;
    await expect(session.load(image('b'), { id: 'b' })).rejects.toMatchObject({
      name: 'ABORTED',
      message: expect.stringContaining('disposed'),
    });
    await expect(session.renderPreview()).rejects.toMatchObject({ name: 'ABORTED' });
    await expect(session.export({ output: { format: 'image/png' } })).rejects.toMatchObject({
      name: 'ABORTED',
    });
    expect(() =>
      session.dispatch({ type: 'test.note.set', id: '1', text: 'one' } as NoteSetOp),
    ).toThrow(expect.objectContaining({ name: 'ABORTED' }));
    session.undo();
    expect(await idleOrHang(session)).toBe('idle');
    expect(renderer.renders).toBe(renders);
    expect(renderer.holds).toBe('a');
  });
});

describe('EditorSession history', () => {
  it('ignores a non-finite time travel index', async () => {
    const { session } = make();
    await session.load(image('a'), { id: 'a' });
    session.dispatch({ type: 'test.note.set', id: '1', text: 'one' } as NoteSetOp);
    session.dispatch({ type: 'test.note.set', id: '2', text: 'two' } as NoteSetOp);
    session.timeTravel(Number.parseInt('', 10));
    expect(session.getEditLog().index).toBe(2);
    session.dispatch({ type: 'test.note.set', id: '3', text: 'three' } as NoteSetOp);
    expect(session.getEditLog().log.ops.map((op) => op.id)).toEqual(['1', '2', '3']);
  });
});

describe('EditorSession dispatch', () => {
  async function ready(extra: Partial<SessionOptions> = {}) {
    const { session } = make(extra);
    await session.load(image('a'), { id: 'a' });
    return session;
  }

  function codeOf(fn: () => void): string | undefined {
    try {
      fn();
    } catch (error) {
      expect(error).toBeInstanceOf(SealpixelError);
      return (error as SealpixelError).name;
    }
    return undefined;
  }

  it('rejects an op of an unknown type with the code the log parse uses', async () => {
    const session = await ready();
    const unknownOp = { type: 'test.note.nope', id: '1' } as unknown as NoteSetOp;
    const unknownPlugin = { type: 'other.set', id: '2' } as unknown as NoteSetOp;
    expect(codeOf(() => session.dispatch(unknownOp))).toBe('INVALID_EDIT_LOG');
    expect(codeOf(() => session.dispatch(unknownPlugin))).toBe('UNKNOWN_PLUGIN');
    expect(session.getEditLog().log.ops).toEqual([]);
  });

  it('rejects an op that fails the plugin schema', async () => {
    const session = await ready();
    const bad = { type: 'test.note.set', id: '1', text: 5 } as unknown as NoteSetOp;
    expect(codeOf(() => session.dispatch(bad))).toBe('INVALID_EDIT_LOG');
    expect(session.getEditLog().log.ops).toEqual([]);
  });

  it('rejects an op without an id instead of dropping it', async () => {
    const session = await ready();
    const noId = { type: 'test.note.set', text: 'one' } as unknown as NoteSetOp;
    const emptyId = { type: 'test.note.set', id: '', text: 'two' } as NoteSetOp;
    expect(codeOf(() => session.dispatch(noId))).toBe('INVALID_EDIT_LOG');
    expect(codeOf(() => session.dispatch(emptyId))).toBe('INVALID_EDIT_LOG');
    expect(codeOf(() => session.dispatch(noId))).toBe('INVALID_EDIT_LOG');
    expect(session.getEditLog().log.ops).toEqual([]);
  });

  it('accepts a log that the registry parse accepts again', async () => {
    const session = await ready();
    session.dispatch({ type: 'test.note.set', id: '1', text: 'one' } as NoteSetOp);
    const { log } = session.getEditLog();
    expect(session.registry.parseEditLog(log)).toEqual(log);
  });

  it('keeps a dispatch with an existing id a no-op', async () => {
    // Only one note: a retry of the first op would violate this if it were checked again.
    const once: SealpixelPlugin<'test.note', NoteDoc> = {
      ...note,
      validate: (_op, { slice }) => ((slice as NoteDoc).text ? 'only one note' : null),
    };
    const session = await ready({ plugins: [once] });
    session.dispatch({ type: 'test.note.set', id: '1', text: 'one' } as NoteSetOp);
    const before = session.getEditLog();
    session.dispatch({ type: 'test.note.set', id: '1', text: 'one' } as NoteSetOp);
    session.dispatch({ type: 'test.note.set', id: '1', text: 'changed' } as NoteSetOp);
    expect(session.getEditLog()).toEqual(before);
    expect(
      codeOf(() => session.dispatch({ type: 'test.note.set', id: '2', text: 'two' } as NoteSetOp)),
    ).toBe('OPTION_VIOLATION');
  });
});

describe('EditorSession previews', () => {
  it('whenIdle resolves after a superseded renderPreview with previews disabled', async () => {
    const { session } = make({ preview: { enabled: false } });
    await session.load(image('a'), { id: 'a' });
    const preview = session.renderPreview();
    session.dispatch({ type: 'test.note.set', id: '1', text: 'one' } as NoteSetOp);
    await expect(preview).rejects.toMatchObject({ name: 'ABORTED' });
    const idle = await Promise.race([
      session.whenIdle().then(() => 'idle'),
      new Promise((resolve) => setTimeout(() => resolve('hang'), 200)),
    ]);
    expect(idle).toBe('idle');
  });

  it('whenIdle resolves when a renderer the session does not own aborts a preview', async () => {
    const { session, renderer } = make();
    renderer.abortRenders = true;
    await session.load(image('a'), { id: 'a' });
    expect(await idleOrHang(session)).toBe('idle');
    expect(session.getState()).toMatchObject({
      previewPending: false,
      error: { name: 'ABORTED' },
    });
  });
});
