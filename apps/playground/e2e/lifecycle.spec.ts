import { expect, type Locator, type Page, test } from '@playwright/test';

const editor = (page: Page) => page.locator('#editor');

interface EditorHandle {
  getSession: () => {
    getState: () => {
      status: string;
      error: { message: string } | null;
      history: { index: number; log: { ops: unknown[] } };
    };
  };
}

async function loadFixture(page: Page) {
  await page.getByRole('button', { name: 'Load fixture' }).click();
  await expect(editor(page).locator('sealpixel-stage canvas')).toBeVisible();
  await expect(editor(page).locator('sealpixel-nav [part="dimensions"]')).toHaveText(
    /Output 120 by 80/,
  );
}

/** Two edits: a brightness step and a quarter turn, which makes the output 80 by 120. */
async function editTwice(page: Page) {
  const ed = editor(page);
  const history = ed.locator('sealpixel-nav input[type="range"]');
  await ed.locator('sealpixel-toolbar [data-tool="finetune"]').click();
  await ed.locator('sealpixel-slider[data-param="brightness"] input').focus();
  await page.keyboard.press('ArrowRight');
  await expect(history).toHaveValue('1');
  await ed.locator('sealpixel-toolbar [data-tool="crop"]').click();
  await ed.locator('[data-action="rotate-right"]').click();
  await expect(history).toHaveValue('2');
  await expect(ed.locator('sealpixel-nav [part="dimensions"]')).toHaveText(/Output 80 by 120/);
}

/** The zoom the stage reports after a ctrl+wheel on its viewport, or null without a listener. */
async function wheelZoom(stage: Locator): Promise<{ before: number; after: number }> {
  return stage.evaluate(async (el) => {
    const s = el as unknown as HTMLElement & { zoom: number; updateComplete: Promise<unknown> };
    const viewport = s.shadowRoot?.querySelector('.viewport') as HTMLElement;
    const before = s.zoom;
    const r = viewport.getBoundingClientRect();
    viewport.dispatchEvent(
      new WheelEvent('wheel', {
        ctrlKey: true,
        deltaY: -100,
        clientX: r.left + r.width / 2,
        clientY: r.top + r.height / 2,
        bubbles: true,
        cancelable: true,
        composed: true,
      }),
    );
    await s.updateComplete;
    return { before, after: s.zoom };
  });
}

async function expectEditsKept(page: Page) {
  const ed = editor(page);
  const history = ed.locator('sealpixel-nav input[type="range"]');
  await expect(ed.locator('sealpixel-stage canvas')).toBeVisible();
  await expect(ed.locator('sealpixel-nav [part="dimensions"]')).toHaveText(/Output 80 by 120/);
  await expect(history).toHaveValue('2');
  await expect(history).toHaveAttribute('max', '2');
  // The history is intact: undo steps back through both edits.
  await ed.locator('sealpixel-nav [part="undo"]').click();
  await expect(ed.locator('sealpixel-nav [part="dimensions"]')).toHaveText(/Output 120 by 80/);
  await expect(history).toHaveValue('1');
}

test.describe('the element in the DOM', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?restore=0');
  });

  test('a move into another parent keeps the session, the history and the gestures', async ({
    page,
  }) => {
    await loadFixture(page);
    await editTwice(page);
    const errors: string[] = [];
    await page.exposeFunction('__onError', (m: string) => errors.push(m));
    await page.evaluate(() => {
      const el = document.getElementById('editor') as HTMLElement;
      el.addEventListener('sealpixel:error', (e) =>
        (window as unknown as { __onError: (m: string) => void }).__onError(
          String((e as CustomEvent).detail?.message ?? (e as CustomEvent).detail),
        ),
      );
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display: grid; min-height: 0; height: 100%';
      el.parentElement?.prepend(wrap);
      wrap.append(el);
    });
    // The same session, not a new one that reloaded the image.
    const zoom = await wheelZoom(editor(page).locator('sealpixel-stage'));
    expect(zoom.after).toBeGreaterThan(zoom.before);
    await expectEditsKept(page);
    expect(errors).toEqual([]);
  });

  test('an element that stays out of the document comes back with its image and edits', async ({
    page,
  }) => {
    await loadFixture(page);
    await editTwice(page);
    await page.evaluate(async () => {
      const el = document.getElementById('editor') as HTMLElement;
      const parent = el.parentElement as HTMLElement;
      el.remove();
      // Long enough for the session to be released.
      await new Promise((resolve) => setTimeout(resolve, 50));
      parent.prepend(el);
    });
    await expectEditsKept(page);
    const zoom = await wheelZoom(editor(page).locator('sealpixel-stage'));
    expect(zoom.after).toBeGreaterThan(zoom.before);
  });

  test('a null editLog or defaultEditLog means no saved log', async ({ page }) => {
    for (const prop of ['defaultEditLog', 'editLog'] as const) {
      await page.goto('/?restore=0');
      const errors: string[] = [];
      await page.exposeFunction(`__onError_${prop}`, (m: string) => errors.push(m));
      await editor(page).evaluate((el, p) => {
        el.addEventListener('sealpixel:error', (e) =>
          (window as unknown as Record<string, (m: string) => void>)[`__onError_${p}`]?.(
            String((e as CustomEvent).detail?.message ?? (e as CustomEvent).detail),
          ),
        );
        (el as unknown as Record<string, unknown>)[p] = null;
      }, prop);
      await loadFixture(page);
      const state = await editor(page).evaluate((el) => {
        const s = (el as unknown as EditorHandle).getSession().getState();
        return { status: s.status, error: s.error?.message ?? null };
      });
      expect(state).toEqual({ status: 'ready', error: null });
      expect(errors).toEqual([]);
    }
  });

  test('a dictionary changes the strings it names and keeps the shipped locale', async ({
    page,
  }) => {
    await loadFixture(page);
    const ed = editor(page);
    await ed.evaluate((el) => {
      const e = el as unknown as { locale: string; dictionary: Record<string, string> };
      e.locale = 'de';
      e.dictionary = { 'nav.download': 'Fertig' };
    });
    await expect(ed.locator('sealpixel-nav [part="download"]')).toHaveText(/Fertig/);
    // Every other string stays German.
    await expect(ed.locator('sealpixel-toolbar [data-tool="crop"]')).toHaveText(/Zuschneiden/);
  });
});

test.describe('the bundled render worker', () => {
  /**
   * A second editor with the default plugins and no renderer, so it starts
   * the bundled worker. `Worker` is replaced first so that the worker script
   * is a 404, which reports only through an error event.
   */
  async function editorWithBrokenWorker(page: Page) {
    await page.goto('/?restore=0');
    await page.evaluate(() => {
      const Original = window.Worker;
      window.Worker = class extends Original {
        constructor(_url: string | URL, options?: WorkerOptions) {
          super(new URL('/no-such-worker.js', location.href), options);
        }
      };
      const el = document.createElement('sealpixel-editor');
      el.id = 'second';
      el.style.cssText = 'position: fixed; inset: 0; z-index: 10';
      const w = window as unknown as { __errors: string[] };
      w.__errors = [];
      el.addEventListener('sealpixel:error', (e) =>
        w.__errors.push(String((e as CustomEvent).detail?.message ?? (e as CustomEvent).detail)),
      );
      document.body.append(el);
    });
    return page.locator('#second');
  }

  async function loadInto(page: Page, bytes: 'fixture' | 'broken' = 'fixture') {
    await page.evaluate(async (which) => {
      const el = document.getElementById('second') as unknown as { src: File };
      if (which === 'broken') {
        // A PNG signature and nothing a decoder can use.
        const junk = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4, 5, 6, 7, 8]);
        el.src = new File([junk], 'broken.png', { type: 'image/png' });
        return;
      }
      const res = await fetch('/fixtures/landscape-120x80.png');
      el.src = new File([await res.blob()], 'landscape.png', { type: 'image/png' });
    }, bytes);
  }

  test('a worker that fails to load falls back to rendering inline', async ({ page }) => {
    const second = await editorWithBrokenWorker(page);
    await loadInto(page);
    await expect(second.locator('sealpixel-stage canvas')).toBeVisible();
    await expect(second.locator('sealpixel-nav [part="dimensions"]')).toHaveText(
      /Output 120 by 80/,
    );
    expect(
      await page.evaluate(() => (window as unknown as { __errors: string[] }).__errors),
    ).toEqual([]);
  });

  test('a failure in the inline fallback reaches sealpixel:error', async ({ page }) => {
    const second = await editorWithBrokenWorker(page);
    await loadInto(page, 'broken');
    // Without the fallback the load waits on the worker forever and nothing is reported.
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __errors: string[] }).__errors.length),
      )
      .toBeGreaterThan(0);
    await expect(second.locator('sealpixel-stage canvas')).toHaveCount(0);
  });
});

test.describe('loading', () => {
  test('a loading source shows the breathing mark, and the first preview fades in', async ({
    page,
  }, testInfo) => {
    await page.goto('/?restore=0');
    // Hold the image so the loading state lasts exactly as long as the test wants.
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/fixtures/landscape-120x80.png', async (route) => {
      await held;
      await route.continue();
    });
    await editor(page).evaluate((el) => {
      (el as unknown as { src: string }).src = '/fixtures/landscape-120x80.png';
    });
    const empty = editor(page).locator('[part="empty"]');
    await expect(empty).toHaveAttribute('role', 'status');
    await expect(empty).toHaveClass(/loading/);
    await expect(empty.locator('.mark .core')).toBeVisible();
    await expect(empty).toContainText('Loading image');
    await expect(editor(page).locator('sealpixel-stage')).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('loading.png') });

    release();
    const content = editor(page).locator('sealpixel-stage .viewport');
    await expect(editor(page).locator('sealpixel-stage canvas')).toBeVisible();
    await expect(content).toHaveClass(/revealed/);
    await expect.poll(() => content.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    await expect(empty).toHaveCount(0);
    await expect(editor(page).locator('sealpixel-nav [part="dimensions"]')).toHaveText(
      /Output 120 by 80/,
    );
  });
});
