import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createEditorSession, type EditorSession } from '@sealpixel/core';
import { defaultPlugins } from '@sealpixel/plugins';
import { afterEach, describe, expect, it } from 'vitest';
import { createRenderer } from '../src/index.js';

// The hand-over of apps/docs/render/edit-in-the-browser.md: the editor keeps
// only a working copy and hands out { log, index }; the host stores it, and
// createRenderer renders the original from it.

const fixtures = join(import.meta.dirname, '..', '..', '..', 'fixtures');
const original = new Uint8Array(readFileSync(join(fixtures, 'images', 'landscape-120x80.png')));
const sessions: EditorSession[] = [];

afterEach(() => {
  for (const s of sessions.splice(0)) s.dispose();
});

async function editInBrowser() {
  // Far below the image, so the session keeps only the working copy, as it
  // does with a 48 MP original under the default limit of 16 MP.
  const session = createEditorSession({
    plugins: defaultPlugins,
    limits: { maxClientMegapixels: 0.001 },
    preview: { debounceMs: 5 },
  });
  sessions.push(session);
  const descriptor = await session.load(
    new File([original], 'IMG_0042.png', { type: 'image/png' }),
  );
  expect(session.getState().resident).toBe(false);
  session.dispatch({
    type: 'redact.add',
    id: 'r1',
    region: { kind: 'rect', rect: { x: 0.25, y: 0.25, width: 0.5, height: 0.25 } },
    mode: 'pixelate',
    amount: 12,
  });
  // A step the user takes back: it stays in the log, after the saved index.
  session.dispatch({ type: 'finetune.set', id: 'f1', params: { brightness: 0.8 } });
  session.undo();
  await session.whenIdle();
  return { descriptor, saved: session.getEditLog() };
}

describe('edit in the browser, render on the server', () => {
  it('renders the saved { log, index } on the original to the bytes a resident export has', async () => {
    const { descriptor, saved: state } = await editInBrowser();
    expect(descriptor).toMatchObject({ id: 'IMG_0042', width: 120, height: 80 });
    // The state survives a round trip through the host's database.
    const saved = JSON.parse(JSON.stringify(state));
    expect(saved.log.ops).toHaveLength(2);
    expect(saved.index).toBe(1);
    expect(saved.log.source.hash).toMatch(/^[0-9a-f]{64}$/);

    const renderer = createRenderer({ plugins: defaultPlugins });
    const output = { format: 'image/jpeg', quality: 0.9 } as const;
    const result = await renderer.render({
      original,
      editLog: saved.log,
      upTo: saved.index,
      output,
    });
    expect(result).toMatchObject({ width: 120, height: 80, mimeType: 'image/jpeg' });

    // A resident session at the same position exports the same bytes, so the
    // undone step did not reach the render.
    const local = createEditorSession({ plugins: defaultPlugins });
    sessions.push(local);
    await local.load(original, { id: 'IMG_0042', editLog: saved });
    expect(local.getState().resident).toBe(true);
    expect(local.getEditLog().index).toBe(1);
    const exported = await local.export({ output });
    expect(exported.hash).toBe(result.hash);

    // Without upTo the undone step renders too.
    const all = await renderer.render({ original, editLog: saved.log, output });
    expect(all.hash).not.toBe(result.hash);
  });

  it('refuses the saved log on another original', async () => {
    const { saved } = await editInBrowser();
    const other = new Uint8Array(readFileSync(join(fixtures, 'images', 'rgba-checker-32x32.png')));
    const renderer = createRenderer({ plugins: defaultPlugins });
    await expect(
      renderer.render({ original: other, editLog: saved.log, upTo: saved.index }),
    ).rejects.toMatchObject({ name: 'SOURCE_MISMATCH' });
  });
});
