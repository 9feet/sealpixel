import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const editor = (page: Page) => page.locator('sealpixel-editor');

/** Waits for the pending preview render, then for the panel it feeds. */
async function settle(page: Page) {
  await editor(page).evaluate((el) =>
    (el as unknown as { getSession: () => { whenIdle: () => Promise<void> } })
      .getSession()
      .whenIdle(),
  );
  await page.waitForTimeout(150);
}

/** Resolves once no transition runs on the stage canvas, such as the eased rotation hint. */
async function canvasStill(page: Page) {
  await editor(page)
    .locator('sealpixel-stage canvas')
    .evaluate((c) => Promise.all(c.getAnimations().map((a) => a.finished.catch(() => undefined))));
}

async function loadFixture(page: Page, query = '') {
  await page.goto(`/?restore=0${query}`);
  await page.getByRole('button', { name: 'Load fixture' }).click();
  await expect(editor(page).locator('sealpixel-stage canvas')).toBeVisible();
  await expect(editor(page).locator('sealpixel-nav [part="dimensions"]')).toHaveText(
    /Output 120 by 80/,
  );
}

test.describe('editor', () => {
  test('loads an image, edits with tools, undoes and redoes', async ({ page }) => {
    await loadFixture(page);
    const history = editor(page).locator('sealpixel-nav input[type="range"]');
    await expect(history).toHaveValue('0');

    await editor(page).locator('sealpixel-toolbar [data-tool="finetune"]').click();
    const brightness = editor(page).locator('sealpixel-slider[data-param="brightness"] input');
    await brightness.focus();
    await page.keyboard.press('ArrowRight');
    await expect(history).toHaveValue('1');
    await expect(history).toHaveAttribute('max', '1');

    await editor(page).locator('sealpixel-toolbar [data-tool="crop"]').click();
    await editor(page).locator('[data-action="rotate-right"]').click();
    await expect(editor(page).locator('sealpixel-nav [part="dimensions"]')).toHaveText(
      /Output 80 by 120/,
    );
    await expect(history).toHaveValue('2');

    await page.keyboard.press('ControlOrMeta+z');
    await expect(editor(page).locator('sealpixel-nav [part="dimensions"]')).toHaveText(
      /Output 120 by 80/,
    );
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect(editor(page).locator('sealpixel-nav [part="dimensions"]')).toHaveText(
      /Output 80 by 120/,
    );

    await history.fill('0');
    await expect(editor(page).locator('sealpixel-nav [part="dimensions"]')).toHaveText(
      /Output 120 by 80/,
    );
  });

  test('dragging a slider shows a CSS tier-A hint and dispatches once on release', async ({
    page,
  }) => {
    await loadFixture(page);
    await editor(page).locator('sealpixel-toolbar [data-tool="finetune"]').click();
    const changes: number[] = [];
    await page.exposeFunction('__onChange', (n: number) => changes.push(n));
    await page.evaluate(() => {
      document.getElementById('editor')?.addEventListener('sealpixel:change', (e) => {
        (window as unknown as { __onChange: (n: number) => void }).__onChange(
          (e as CustomEvent).detail.index,
        );
      });
    });
    const input = editor(page).locator('sealpixel-slider[data-param="brightness"] input');
    const box = (await input.boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, y, { steps: 5 });
    await page.mouse.move(box.x + box.width * 0.75, y, { steps: 5 });
    const filterDuringDrag = await editor(page)
      .locator('sealpixel-stage canvas')
      .evaluate((c) => (c as HTMLElement).style.filter);
    expect(filterDuringDrag).toContain('brightness(');
    expect(changes).toEqual([]);
    await page.mouse.up();
    await expect(editor(page).locator('sealpixel-nav input[type="range"]')).toHaveValue('1');
    await expect.poll(() => changes.length).toBe(1);
    await expect
      .poll(() =>
        editor(page)
          .locator('sealpixel-stage canvas')
          .evaluate((c) => (c as HTMLElement).style.filter),
      )
      .toMatch(/^(none)?$/);
  });

  test('crop gizmo drag changes the rect and applies on release', async ({ page }) => {
    await loadFixture(page);
    await editor(page).locator('sealpixel-toolbar [data-tool="crop"]').click();
    const handle = editor(page).locator('sealpixel-stage svg [data-handle="se"]');
    await expect(handle).toBeVisible();
    const box = (await handle.boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x - 60, box.y - 40, { steps: 8 });
    await page.mouse.up();
    await expect(editor(page).locator('sealpixel-nav input[type="range"]')).toHaveValue('1');
    await expect(editor(page).locator('sealpixel-nav [part="dimensions"]')).not.toHaveText(
      /120 by 80/,
    );
    await expect(editor(page).locator('sealpixel-nav [part="dimensions"]')).toHaveText(
      /Output \d+ by \d+/,
    );
  });

  test('filter presets and resize dispatch ops', async ({ page }) => {
    await loadFixture(page);
    await editor(page).locator('sealpixel-toolbar [data-tool="filter"]').click();
    await editor(page).locator('[data-preset="sepia"]').click();
    await expect(editor(page).locator('[data-preset="sepia"]')).toHaveJSProperty('pressed', true);
    await editor(page).locator('sealpixel-toolbar [data-tool="resize"]').click();
    await editor(page).locator('[data-field="width"]').fill('60');
    await editor(page).locator('[data-field="width"]').press('Enter');
    await expect(editor(page).locator('sealpixel-nav [part="dimensions"]')).toHaveText(
      /Output 60 by 40/,
    );
  });

  test('redact tool draws a rectangle and a freeform region', async ({ page }) => {
    await loadFixture(page);
    await editor(page).locator('sealpixel-toolbar [data-tool="redact"]').click();
    const canvas = editor(page).locator('sealpixel-stage svg [data-canvas]');
    await expect(canvas).toBeVisible();
    const box = (await canvas.boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6, { steps: 6 });
    await page.mouse.up();
    await expect(editor(page).locator('sealpixel-nav input[type="range"]')).toHaveValue('1');
    await expect(editor(page).locator('sealpixel-stage svg [data-region]')).toHaveCount(1);
    // The default options start a new region as mosaic.
    await expect(editor(page).locator('[data-mode="mosaic"]')).toHaveJSProperty('pressed', true);

    // The new region is selected: switching the mode updates it (one more op).
    await editor(page).locator('[data-shape="path"]').click();
    await editor(page).locator('[data-mode="blur"]').click();
    await expect(editor(page).locator('sealpixel-nav input[type="range"]')).toHaveValue('2');
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.2);
    await page.mouse.down();
    for (const [fx, fy] of [
      [0.9, 0.3],
      [0.85, 0.7],
      [0.6, 0.8],
      [0.55, 0.5],
    ]) {
      await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy, { steps: 4 });
    }
    await page.mouse.up();
    await expect(editor(page).locator('sealpixel-nav input[type="range"]')).toHaveValue('3');
    await expect(editor(page).locator('sealpixel-stage svg [data-region]')).toHaveCount(2);

    // The trash handle above the selected (last drawn) region deletes it; no list in the panel.
    await expect(editor(page).locator('[part="panel"] .list')).toHaveCount(0);
    await editor(page).locator('sealpixel-stage svg [data-action="delete"]').click();
    await expect(editor(page).locator('sealpixel-stage svg [data-region]')).toHaveCount(1);

    // Dragging a region moves it and records one update op.
    const region = editor(page).locator('sealpixel-stage svg [data-region]');
    const before = (await region.boundingBox()) as { x: number; y: number };
    await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.45);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.35, { steps: 5 });
    await page.mouse.up();
    await expect(editor(page).locator('sealpixel-nav input[type="range"]')).toHaveValue('5');
    const after = (await region.boundingBox()) as { x: number; y: number };
    expect(after.x).toBeLessThan(before.x - 5);
    expect(after.y).toBeLessThan(before.y - 5);
    await expect(editor(page).locator('sealpixel-nav [part="dimensions"]')).toHaveText(
      /Output 120 by 80/,
    );
  });

  test('a focused overlay shape shows its focus by stroke, not by a zoomed outline', async ({
    page,
  }) => {
    await loadFixture(page);
    const ed = editor(page);
    await ed.locator('sealpixel-toolbar [data-tool="redact"]').click();
    const canvas = ed.locator('sealpixel-stage svg [data-canvas]');
    const box = (await canvas.boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.4);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6, { steps: 6 });
    await page.mouse.up();
    await expect(ed.locator('sealpixel-nav input[type="range"]')).toHaveValue('1');
    // The tool moves the focus to the region it just drew. That focus is not
    // focus-visible after a pointer drag, and Chromium then drew its own ring.
    const drawn = ed.locator('sealpixel-stage svg [data-region]');
    await expect(drawn).toBeFocused();
    expect(await drawn.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('none');
    // The 120 by 80 fixture shows at a large zoom: an outline would grow with it.
    const focusStyle = (selector: string) =>
      ed.locator(selector).evaluate((el) => {
        const s = getComputedStyle(el);
        const ring = el.querySelector(':scope > circle') ?? el;
        return {
          visible: el.matches(':focus-visible'),
          outline: s.outlineStyle,
          stroke: getComputedStyle(ring).stroke,
        };
      });
    const focusColour = await ed.evaluate((el) =>
      getComputedStyle(el).getPropertyValue('--sealpixel-color-focus').trim(),
    );
    expect(focusColour).not.toBe('');
    const swatch = await page.evaluate((c) => {
      const probe = document.createElement('div');
      probe.style.color = c;
      document.body.append(probe);
      const rgb = getComputedStyle(probe).color;
      probe.remove();
      return rgb;
    }, focusColour);
    for (const selector of [
      'sealpixel-stage svg [data-region]',
      'sealpixel-stage svg [data-action="delete"]',
    ]) {
      // A key press first: WebKit shows a scripted focus as focus-visible only after a non-modifier key.
      await page.keyboard.press('F2');
      await ed.locator(selector).focus();
      const style = await focusStyle(selector);
      expect(style.visible, selector).toBe(true);
      expect(style.outline, selector).toBe('none');
      expect(style.stroke, selector).toBe(swatch);
    }
  });

  test('annotate tool draws shapes and text and moves a shape', async ({ page }) => {
    await loadFixture(page);
    await editor(page).locator('sealpixel-toolbar [data-tool="annotate"]').click();
    const canvas = editor(page).locator('sealpixel-stage svg [data-canvas]');
    await expect(canvas).toBeVisible();
    const box = (await canvas.boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    const drag = async (x0: number, y0: number, x1: number, y1: number) => {
      await page.mouse.move(box.x + box.width * x0, box.y + box.height * y0);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * x1, box.y + box.height * y1, { steps: 6 });
      await page.mouse.up();
    };
    await drag(0.1, 0.1, 0.4, 0.4);
    await expect(editor(page).locator('sealpixel-nav input[type="range"]')).toHaveValue('1');
    // Outlines follow the shape and never paint over it: the ellipse gizmo is an <ellipse> with a see-through fill.
    await editor(page).locator('[data-kind="ellipse"]').click();
    await drag(0.5, 0.1, 0.8, 0.4);
    await expect(editor(page).locator('sealpixel-nav input[type="range"]')).toHaveValue('2');
    const gizmo = editor(page).locator('sealpixel-stage svg ellipse[data-shape]');
    await expect(gizmo).toHaveCount(1);
    expect(await gizmo.evaluate((el) => getComputedStyle(el).fill)).not.toBe('rgb(0, 0, 0)');
    // Deleting happens on the stage: a trash handle floats above the selected shape.
    await expect(editor(page).locator('[part="panel"] [data-action="delete"]')).toHaveCount(0);
    await editor(page).locator('sealpixel-stage svg [data-action="delete"]').click();
    await expect(editor(page).locator('sealpixel-nav input[type="range"]')).toHaveValue('3');
    await expect(editor(page).locator('sealpixel-stage svg [data-action="delete"]')).toHaveCount(0);
    await editor(page).locator('[data-kind="arrow"]').click();
    await drag(0.9, 0.9, 0.6, 0.6);
    await expect(editor(page).locator('sealpixel-nav input[type="range"]')).toHaveValue('4');
    await editor(page).locator('[data-kind="text"]').click();
    await drag(0.1, 0.6, 0.6, 0.8);
    await expect(editor(page).locator('sealpixel-nav input[type="range"]')).toHaveValue('5');
    await expect(editor(page).locator('[data-field="text"]')).toBeVisible();
    await editor(page).locator('[data-field="text"]').fill('Hello');
    await editor(page).locator('[data-field="text"]').press('Tab');
    await expect(editor(page).locator('sealpixel-nav input[type="range"]')).toHaveValue('6');
    // The text preview needs the font asset: the preview must land without an error.
    await expect
      .poll(() =>
        editor(page).evaluate((el) => {
          const s = (
            el as unknown as {
              getSession: () => {
                getState: () => {
                  previewPending: boolean;
                  error: { message: string } | null;
                  preview: { version: number } | null;
                  version: number;
                };
              };
            }
          )
            .getSession()
            .getState();
          return s.error
            ? `error: ${s.error.message}`
            : s.previewPending
              ? 'pending'
              : s.preview?.version === s.version
                ? 'ok'
                : 'stale';
        }),
      )
      .toBe('ok');
    await expect(editor(page).locator('sealpixel-stage svg [data-shape]')).toHaveCount(3);
    // Move the first shape: drag its outline.
    const first = editor(page).locator('sealpixel-stage svg [data-shape]').first();
    const fb = (await first.boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    await page.mouse.move(fb.x + 2, fb.y + fb.height / 2);
    await page.mouse.down();
    await page.mouse.move(fb.x + 40, fb.y + fb.height / 2 + 20, { steps: 5 });
    await page.mouse.up();
    await expect(editor(page).locator('sealpixel-nav input[type="range"]')).toHaveValue('7');
    await expect(editor(page).locator('sealpixel-nav [part="dimensions"]')).toHaveText(
      /Output 120 by 80/,
    );
  });

  test('sticker upload, frame and watermark tools dispatch and preview', async ({ page }) => {
    await loadFixture(page);
    await editor(page).locator('sealpixel-toolbar [data-tool="sticker"]').click();
    await editor(page)
      .locator('[data-field="upload"]')
      .setInputFiles({
        name: 'logo.png',
        mimeType: 'image/png',
        buffer: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
          'base64',
        ),
      });
    await expect(editor(page).locator('sealpixel-nav input[type="range"]')).toHaveValue('1');
    await expect(editor(page).locator('sealpixel-stage svg [data-item]')).toHaveCount(1);
    await expect(editor(page).locator('sealpixel-stage svg [data-action="delete"]')).toHaveCount(1);
    await expect(editor(page).locator('[data-asset="sticker.logo"]')).toBeVisible();

    await editor(page).locator('sealpixel-toolbar [data-tool="frame"]').click();
    await editor(page).locator('[data-style="polaroid"]').click();
    await expect(editor(page).locator('sealpixel-nav input[type="range"]')).toHaveValue('2');
    // Thickness is configuration (frame.defaults.thickness): only the radius has a slider.
    await expect(editor(page).locator('[data-param="radius"]')).toBeVisible();
    await expect(editor(page).locator('[data-param="thickness"]')).toHaveCount(0);

    await editor(page).locator('sealpixel-toolbar [data-tool="watermark"]').click();
    await editor(page).locator('[data-source="text"]').click();
    await expect(editor(page).locator('sealpixel-nav input[type="range"]')).toHaveValue('3');
    await editor(page).locator('select[data-field="anchor"]').selectOption('tl');
    await editor(page).locator('[data-field="tile"]').check();
    await expect(editor(page).locator('sealpixel-nav input[type="range"]')).toHaveValue('5');
    await expect
      .poll(() =>
        editor(page).evaluate((el) => {
          const s = (
            el as unknown as {
              getSession: () => {
                getState: () => {
                  previewPending: boolean;
                  error: { message: string } | null;
                  preview: { version: number } | null;
                  version: number;
                };
              };
            }
          )
            .getSession()
            .getState();
          return s.error
            ? `error: ${s.error.message}`
            : s.previewPending
              ? 'pending'
              : s.preview?.version === s.version
                ? 'ok'
                : 'stale';
        }),
      )
      .toBe('ok');
    const saved = await editor(page).evaluate(
      (el) =>
        (
          el as unknown as {
            getEditLog: () => { log: { assets?: { id: string; hash: string }[] } };
          }
        ).getEditLog().log.assets,
    );
    expect(saved).toEqual([
      expect.objectContaining({
        id: 'sticker.logo',
        hash: expect.stringMatching(/^[0-9a-f]{64}$/),
      }),
    ]);
  });

  test('third-party example plugins render through the worker: wasm invert and spotlight gizmo', async ({
    page,
  }) => {
    await loadFixture(page);
    await editor(page).locator('sealpixel-toolbar [data-tool="acme.invert"]').click();
    const slider = editor(page).locator('sealpixel-slider[data-param="strength"] input');
    await slider.focus();
    await page.keyboard.press('End');
    await expect(editor(page).locator('sealpixel-nav input[type="range"]')).toHaveValue('1');
    await editor(page).locator('sealpixel-toolbar [data-tool="acme.spotlight"]').click();
    await editor(page).locator('[data-action="add"]').click();
    await expect(editor(page).locator('sealpixel-nav input[type="range"]')).toHaveValue('2');
    const spot = editor(page).locator('sealpixel-stage svg [data-spot]');
    await expect(spot).toBeVisible();
    const b = (await spot.boundingBox()) as { x: number; y: number; width: number; height: number };
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + 40, b.y + b.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect(editor(page).locator('sealpixel-nav input[type="range"]')).toHaveValue('3');
    await expect
      .poll(() =>
        editor(page).evaluate((el) => {
          const s = (
            el as unknown as {
              getSession: () => {
                getState: () => {
                  previewPending: boolean;
                  error: { message: string } | null;
                  preview: { version: number } | null;
                  version: number;
                };
              };
            }
          )
            .getSession()
            .getState();
          return s.error
            ? `error: ${s.error.message}`
            : s.previewPending
              ? 'pending'
              : s.preview?.version === s.version
                ? 'ok'
                : 'stale';
        }),
      )
      .toBe('ok');
  });

  test('filter thumbnails keep showing the image without the chosen preset', async ({ page }) => {
    await loadFixture(page);
    await editor(page).locator('sealpixel-toolbar [data-tool="filter"]').click();
    const tile = (preset: string) => editor(page).locator(`[data-preset="${preset}"] img.thumb`);
    await expect(tile('none')).toBeVisible();
    const before = {
      none: await tile('none').getAttribute('src'),
      grayscale: await tile('grayscale').getAttribute('src'),
      sepia: await tile('sepia').getAttribute('src'),
    };
    expect(before.none).not.toBe(before.grayscale);

    // Choosing one preset must not push it through the others: every tile
    // still shows the preset applied to the image without a filter.
    await editor(page).locator('[data-preset="sepia"]').click();
    await expect(editor(page).locator('sealpixel-nav input[type="range"]')).toHaveValue('1');
    // The preview the tiles used to be built from lands a moment after the
    // dispatch; comparing before it does would pass on the stale render.
    await settle(page);
    expect(await tile('none').getAttribute('src')).toBe(before.none);
    expect(await tile('grayscale').getAttribute('src')).toBe(before.grayscale);
    expect(await tile('sepia').getAttribute('src')).toBe(before.sepia);

    // An edit that is not a filter does change them.
    await editor(page).locator('sealpixel-toolbar [data-tool="crop"]').click();
    await editor(page).locator('[data-action="rotate-right"]').click();
    await editor(page).locator('sealpixel-toolbar [data-tool="filter"]').click();
    await settle(page);
    await expect.poll(() => tile('none').getAttribute('src')).not.toBe(before.none);
  });

  test('annotate shows the controls a shape actually has', async ({ page }) => {
    await loadFixture(page);
    const ed = editor(page);
    await ed.locator('sealpixel-toolbar [data-tool="annotate"]').click();

    // A rectangle has a stroke, so it gets a width and a fill, and no font.
    await expect(ed.locator('sealpixel-stepper[data-param="width"]')).toBeVisible();
    await expect(ed.locator('[data-field="fill-enabled"]')).toBeVisible();
    await expect(ed.locator('sealpixel-stepper[data-param="size"]')).toHaveCount(0);
    await expect(ed.locator('[data-field="font"]')).toHaveCount(0);

    // Draw a text box: the typography appears and the stroke controls go, because
    // neither line width nor fill reaches a text shape.
    await ed.locator('[data-kind="text"]').click();
    const stage = (await ed.locator('sealpixel-stage').boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    await page.mouse.move(stage.x + stage.width * 0.35, stage.y + stage.height * 0.4);
    await page.mouse.down();
    await page.mouse.move(stage.x + stage.width * 0.6, stage.y + stage.height * 0.55, { steps: 8 });
    await page.mouse.up();
    await expect(ed.locator('[data-field="text"]')).toBeVisible();
    await expect(ed.locator('sealpixel-stepper[data-param="width"]')).toHaveCount(0);
    await expect(ed.locator('[data-field="fill-enabled"]')).toHaveCount(0);
    await expect(ed.locator('sealpixel-stepper[data-param="size"]')).toBeVisible();
    await expect(ed.locator('sealpixel-stepper[data-param="line-height"]')).toBeVisible();
    await expect(ed.locator('[data-align="center"]')).toBeVisible();

    // Align, line height and background are in the log format and now reach it.
    await ed.locator('[data-align="center"]').click();
    await expect
      .poll(async () =>
        ed.evaluate((el) =>
          JSON.stringify(
            (
              el as unknown as {
                getSession: () => { getEditLog: () => { log: { ops: unknown[] } } };
              }
            )
              .getSession()
              .getEditLog()
              .log.ops.at(-1) ?? {},
          ),
        ),
      )
      .toContain('"align":"center"');
  });

  test('a control is 32px for a pointer and the bar fits every tool', async ({ page }) => {
    await loadFixture(page);
    const ed = editor(page);
    const height = () =>
      ed
        .locator('sealpixel-toolbar [data-tool="crop"]')
        .evaluate((el) => Math.round(el.getBoundingClientRect().height));
    await expect.poll(height).toBeGreaterThan(0);

    const tools = await ed
      .locator('sealpixel-toolbar [data-tool]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-tool')));
    for (const tool of tools) {
      await ed.locator(`sealpixel-toolbar [data-tool="${tool}"]`).click();
      const fits = await ed.evaluate((el) => {
        const p = el.shadowRoot?.querySelector('.panel') as HTMLElement;
        return p.scrollHeight <= p.clientHeight + 1;
      });
      expect(fits, `${tool} panel overflows the bar`).toBe(true);
    }
  });

  test('a magnitude is a stepper and it types, steps and clamps', async ({ page }) => {
    await loadFixture(page);
    const ed = editor(page);
    await ed.locator('sealpixel-toolbar [data-tool="frame"]').click();
    await ed.locator('[data-style="solid"]').click();
    const radius = ed.locator('sealpixel-stepper[data-param="radius"]');
    const field = radius.locator('input');
    await expect(field).toHaveValue('0');

    // The plus button steps by one and commits.
    await radius.locator('[part="step-up"]').click();
    await expect(field).toHaveValue('1');
    await expect(ed.locator('sealpixel-nav input[type="range"]')).toHaveValue('2');

    // A typed value is taken; one past the end is clamped rather than kept.
    await field.fill('24');
    await field.press('Enter');
    await expect(field).toHaveValue('24');
    await field.fill('99999');
    await field.press('Enter');
    await expect.poll(async () => Number(await field.inputValue())).toBeLessThanOrEqual(512);

    // At the floor the minus button is out of reach.
    await field.fill('0');
    await field.press('Enter');
    await expect(radius.locator('[part="step-down"]')).toBeDisabled();
  });

  test('resize keeps the proportions until the link is opened', async ({ page }) => {
    await loadFixture(page);
    const ed = editor(page);
    await ed.locator('sealpixel-toolbar [data-tool="resize"]').click();
    const width = ed.locator('[data-field="width"]');
    const height = ed.locator('[data-field="height"]');
    // The source is 120 by 80; both fields rest on it rather than sitting empty.
    await expect(width).toHaveValue('120');
    await expect(height).toHaveValue('80');
    // Closed link: a width writes the height with it, at the source's ratio.
    // Downwards, because upscaling is off by default and would not be applied.
    await width.fill('60');
    await width.press('Enter');
    await expect(height).toHaveValue('40');
    await expect(ed.locator('sealpixel-nav [part="dimensions"]')).toHaveText(/Output 60 by 40/);
    // A closed link has nothing for a fit mode to decide.
    await expect(ed.locator('[data-field="fit"]')).toHaveCount(0);

    // Opened, the two are independent again and the fit mode comes back.
    await ed.locator('[data-action="link"]').click();
    await expect(ed.locator('[data-field="fit"]')).toBeVisible();
    await height.fill('20');
    await height.press('Enter');
    await expect(width).toHaveValue('60');
    // 60 by 20 is now a box to fit into, not a size: `contain` puts the 3:2
    // source inside it at 30 by 20. That is the fit mode being back in charge.
    await expect(ed.locator('sealpixel-nav [part="dimensions"]')).toHaveText(/Output 30 by 20/);
  });

  test('an undo inside the crop tool is visible on the stage', async ({ page }) => {
    await loadFixture(page);
    const ed = editor(page);
    await ed.locator('sealpixel-toolbar [data-tool="crop"]').click();
    const corner = ed.locator('sealpixel-stage [data-handle="se"]');
    const frame = ed.locator('sealpixel-stage [data-handle="move"]');
    const frameWidth = async () => ((await frame.boundingBox()) as { width: number }).width;
    const full = await frameWidth();

    const box = (await corner.boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x - 90, box.y - 70, { steps: 8 });
    await page.mouse.up();
    await expect.poll(frameWidth).toBeLessThan(full - 50);

    await ed.evaluate((el) => (el as unknown as { undo: () => void }).undo());
    await expect.poll(frameWidth).toBeCloseTo(full, 0);

    await ed.evaluate((el) => (el as unknown as { redo: () => void }).redo());
    await expect.poll(frameWidth).toBeLessThan(full - 50);
  });

  test('a crop keeps the whole image under the mask, and leaving the tool is animated', async ({
    page,
  }) => {
    await loadFixture(page);
    const ed = editor(page);
    await ed.locator('sealpixel-toolbar [data-tool="crop"]').click();
    const scrim = ed.locator('sealpixel-stage [data-crop-scrim]');
    const corner = ed.locator('sealpixel-stage [data-handle="se"]');
    const maskOpacity = () => scrim.evaluate((e) => getComputedStyle(e).fillOpacity);
    const clip = () =>
      ed.locator('sealpixel-stage canvas').evaluate((e) => getComputedStyle(e).clipPath);
    const canvasWidth = () =>
      ed.locator('sealpixel-stage canvas').evaluate((c) => (c as HTMLCanvasElement).width);
    expect(await maskOpacity()).toBe('0.5');

    const box = (await corner.boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x - 90, box.y - 70, { steps: 8 });
    await page.mouse.up();
    await expect(ed.locator('sealpixel-nav [part="dimensions"]')).not.toHaveText(/120 by 80/);

    // The crop is in the log, but the stage does not change while the tool is
    // active: the whole image stays, with the mask over the part that goes.
    // 800 ms is longer than any transition of the editor.
    await page.waitForTimeout(800);
    expect(await maskOpacity()).toBe('0.5');
    expect(await clip()).toBe('none');
    expect(await canvasWidth()).toBe(120);
    await expect(ed.locator('sealpixel-stage [data-crop-handles]')).toBeVisible();

    // Leaving crop is the moment the image becomes the crop, so it is a move
    // and not a cut. Every other tool switch stays instant.
    await ed.locator('sealpixel-toolbar [data-tool="finetune"]').click();
    await expect
      .poll(() =>
        ed
          .locator('sealpixel-stage .content')
          .evaluate((e) => getComputedStyle(e).transitionDuration),
      )
      .toBe('0.32s');
    await expect.poll(canvasWidth).toBeLessThan(120);
  });

  test('a rotation from the slider lands where the slide showed it', async ({ page }) => {
    await loadFixture(page);
    const ed = editor(page);
    await ed.locator('sealpixel-toolbar [data-tool="crop"]').click();
    const corner = ed.locator('sealpixel-stage [data-handle="se"]');

    const box = (await corner.boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x - 90, box.y - 70, { steps: 8 });
    await page.mouse.up();
    await settle(page);

    const slider = ed.locator('sealpixel-slider[data-param="rotation"] input');
    const sb = (await slider.boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
    await page.mouse.down();
    await page.mouse.move(sb.x + sb.width / 2 + 30, sb.y + sb.height / 2, { steps: 6 });

    // Landing does not jump: the stage keeps its zoom for a turned preview, so
    // the picture and the crop frame are where the hint showed them. Measured
    // on the canvas box and on the frame, against the rendered preview, which
    // is the rotated box in pixels (the fixture is 120 by 80 unrotated).
    const boxes = () =>
      ed.evaluate((el) => {
        const stage = el.shadowRoot?.querySelector('sealpixel-stage') as HTMLElement;
        const root = stage.shadowRoot as ShadowRoot;
        const canvas = root.querySelector('canvas') as HTMLCanvasElement;
        const frame = root.querySelector('[data-handle="move"]') as Element;
        const c = canvas.getBoundingClientRect();
        const f = frame.getBoundingClientRect();
        return {
          w: c.width,
          h: c.height,
          px: canvas.width,
          fw: f.width,
          fh: f.height,
          fx: f.x,
          fy: f.y,
        };
      });
    // The hint eases into its angle; measure it once it has arrived.
    await canvasStill(page);
    const held = await boxes();
    expect(held.px).toBe(120);
    await page.mouse.up();
    await expect.poll(async () => (await boxes()).px).not.toBe(120);
    const landed = await boxes();
    expect(Math.abs(landed.w - held.w)).toBeLessThan(1.5);
    expect(Math.abs(landed.h - held.h)).toBeLessThan(1.5);
    // This crop hangs in the box's corner and cannot keep its size at this
    // angle, so the frame shrinks — about its centre, which does not move.
    expect(landed.fw).toBeLessThanOrEqual(held.fw + 0.5);
    expect(Math.abs(landed.fx + landed.fw / 2 - (held.fx + held.fw / 2))).toBeLessThan(1.5);
    expect(Math.abs(landed.fy + landed.fh / 2 - (held.fy + held.fh / 2))).toBeLessThan(1.5);
  });

  test('a rotation keeps the crop where it is and inside the image; a quarter turn turns it', async ({
    page,
  }) => {
    await loadFixture(page);
    const ed = editor(page);
    await ed.locator('sealpixel-toolbar [data-tool="crop"]').click();
    const dims = ed.locator('sealpixel-nav [part="dimensions"]');
    const rotateTo = (deg: number) =>
      ed.locator('sealpixel-slider[data-param="rotation"] input').evaluate((input, v) => {
        const el = input as HTMLInputElement;
        el.value = String(v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }, deg);
    const crop = (rect: { x: number; y: number; width: number; height: number }) =>
      ed.evaluate(
        (el, r) =>
          (el as unknown as { getSession: () => { dispatch: (op: unknown) => void } })
            .getSession()
            .dispatch({ type: 'crop.set', id: `t-${Date.now()}`, rect: r, rotation: 0 }),
        rect,
      );

    // A centred crop that fits inside the turned image keeps its output size:
    // the frame stays, the image turns behind it. The rect is normalised to
    // the rotated bounding box, so an untouched rect would have grown.
    await crop({ x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
    await expect(dims).toHaveText(/Output 60 by 40/);
    await rotateTo(20);
    await expect(dims).toHaveText(/Output 60 by 40/);
    await rotateTo(0);
    await expect(dims).toHaveText(/Output 60 by 40/);

    // A crop at the corner of the box cannot keep its size at 30°: it shrinks
    // instead of growing, and none of its pixels lie outside the image.
    await crop({ x: 0, y: 0, width: 0.8, height: 0.75 });
    await expect(dims).toHaveText(/Output 96 by 60/);
    await rotateTo(30);
    // The nav follows the render, so wait for it to leave the old size.
    await expect(dims).not.toHaveText(/Output 96 by 60/);
    const text = (await dims.textContent()) ?? '';
    const [w, h] = (text.match(/(\d+) by (\d+)/) ?? []).slice(1).map(Number);
    expect(w).toBeLessThan(96);
    expect(h).toBeLessThan(60);
    await ed.locator('sealpixel-toolbar [data-tool="finetune"]').click();
    await settle(page);
    const alphas = await ed.locator('sealpixel-stage canvas').evaluate((e) => {
      const c = e as HTMLCanvasElement;
      const ctx = c.getContext('2d') as CanvasRenderingContext2D;
      const a = (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[3];
      return [a(0, 0), a(c.width - 1, 0), a(0, c.height - 1), a(c.width - 1, c.height - 1)];
    });
    expect(alphas).toEqual([255, 255, 255, 255]);

    // A quarter turn turns the crop with the image: the output turns too.
    await ed.locator('sealpixel-toolbar [data-tool="crop"]').click();
    await crop({ x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
    await expect(dims).toHaveText(/Output 60 by 40/);
    await ed.locator('[data-action="rotate-right"]').click();
    await expect(dims).toHaveText(/Output 40 by 60/);
    await ed.locator('[data-action="rotate-left"]').click();
    await expect(dims).toHaveText(/Output 60 by 40/);
  });

  test('the slider straightens within ±45° by hundredths of its range; the buttons own the quarters', async ({
    page,
  }) => {
    await loadFixture(page);
    const ed = editor(page);
    await ed.locator('sealpixel-toolbar [data-tool="crop"]').click();
    const slider = ed.locator('sealpixel-slider[data-param="rotation"]');
    const input = slider.locator('input');
    const output = slider.locator('output');
    const history = ed.locator('sealpixel-nav input[type="range"]');
    const rotation = () =>
      ed.evaluate(
        (el) =>
          (
            el as unknown as {
              getSession: () => { getDocument: () => { crop: { rotation: number } } };
            }
          )
            .getSession()
            .getDocument().crop.rotation,
      );
    const cropOps = () =>
      ed.evaluate(
        (el) =>
          (
            el as unknown as {
              getSession: () => { getEditLog: () => { log: { ops: { type: string }[] } } };
            }
          )
            .getSession()
            .getEditLog()
            .log.ops.filter((op) => op.type === 'crop.set').length,
      );
    await expect(input).toHaveAttribute('min', '-45');
    await expect(input).toHaveAttribute('max', '45');

    // A click on the dial puts the keyboard on it — the input, not the editor
    // that the click's default focus move would reach — and writes nothing.
    await slider.locator('[part="dial"]').click();
    await expect(input).toBeFocused();
    await expect(history).toHaveValue('0');

    // An arrow moves a hundredth of the 90° range, rounded to the 0.5° step:
    // 0.9° becomes 1°. Three quick presses show 3° and write one op once the
    // keys rest, as a held key would.
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(output).toHaveText('3.0°');
    await expect(history).toHaveValue('1');
    expect(await cropOps()).toBe(1);
    expect((await rotation()) * (180 / Math.PI)).toBeCloseTo(3, 6);
    // Shift moves a tenth: 9°.
    await page.keyboard.press('Shift+ArrowRight');
    await expect(output).toHaveText('12.0°');
    await expect(history).toHaveValue('2');
    expect((await rotation()) * (180 / Math.PI)).toBeCloseTo(12, 6);

    // A quarter turn keeps the straightening: the slider stays at 12° and
    // the document carries 102°.
    await ed.locator('[data-action="rotate-right"]').click();
    await expect(history).toHaveValue('3');
    expect((await rotation()) * (180 / Math.PI)).toBeCloseTo(102, 6);
    await expect(output).toHaveText('12.0°');
    await expect(input).toHaveValue('12');

    // The end of the range is shared by two splits: 45° is a quarter less
    // and +45°, or a quarter more and −45°. The slider stays at the end the
    // user put it on, through a quarter turn.
    await input.evaluate((el) => {
      const i = el as HTMLInputElement;
      i.value = '-45';
      i.dispatchEvent(new Event('input', { bubbles: true }));
      i.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await expect(history).toHaveValue('4');
    expect((await rotation()) * (180 / Math.PI)).toBeCloseTo(45, 6);
    await expect(output).toHaveText('-45.0°');
    await ed.locator('[data-action="rotate-left"]').click();
    await expect(history).toHaveValue('5');
    expect((await rotation()) * (180 / Math.PI)).toBeCloseTo(-45, 6);
    await expect(output).toHaveText('-45.0°');
  });

  test('the font-size token sizes every text, not only what inherits', async ({ page }) => {
    await loadFixture(page);
    const ed = editor(page);
    const sizes = () =>
      ed.evaluate((el) => {
        const root = (el as HTMLElement & { shadowRoot: ShadowRoot }).shadowRoot;
        const px = (e: Element | null | undefined) =>
          e ? Number.parseFloat(getComputedStyle(e).fontSize) : Number.NaN;
        const toolbar = root.querySelector('sealpixel-toolbar')?.shadowRoot;
        const nav = root.querySelector('sealpixel-nav')?.shadowRoot;
        const slider = root.querySelector('sealpixel-slider')?.shadowRoot;
        return {
          tool: px(toolbar?.querySelector('[data-tool] .label')),
          icon: px(toolbar?.querySelector('[data-tool] .icon')),
          status: px(nav?.querySelector('.status')),
          dialLabel: px(slider?.querySelector('label')),
          dialValue: px(slider?.querySelector('output')),
        };
      });
    const before = await sizes();
    expect(before.tool).toBeCloseTo(11, 1);
    expect(before.icon).toBeCloseTo(20, 1);
    expect(before.dialValue).toBeCloseTo(13, 1);
    // Half as large again: every text follows, at its own share of the token.
    await ed.evaluate((el) =>
      (el as HTMLElement).style.setProperty('--sealpixel-font-size', '21px'),
    );
    const after = await sizes();
    for (const key of Object.keys(before) as (keyof typeof before)[]) {
      expect(after[key], key).toBeCloseTo(before[key] * 1.5, 1);
    }
  });

  for (const outside of ['forbid', 'allow'] as const) {
    test(`at an angle a handle drag ${outside === 'forbid' ? 'stops at the image' : 'may reach the box'} (outside: ${outside})`, async ({
      page,
    }) => {
      await loadFixture(page, outside === 'allow' ? '&crop-outside=allow' : '');
      const ed = editor(page);
      await ed.locator('sealpixel-toolbar [data-tool="crop"]').click();
      await ed.evaluate((el) =>
        (el as unknown as { getSession: () => { dispatch: (op: unknown) => void } })
          .getSession()
          .dispatch({
            type: 'crop.set',
            id: 'angle',
            rect: { x: 0.3, y: 0.3, width: 0.3, height: 0.3 },
            rotation: Math.PI / 6,
          }),
      );
      await settle(page);
      // Pull the south-east corner far past everything.
      const corner = ed.locator('sealpixel-stage [data-handle="se"]');
      const box = (await corner.boundingBox()) as {
        x: number;
        y: number;
        width: number;
        height: number;
      };
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + 400, box.y + 400, { steps: 10 });
      await page.mouse.up();
      const rect = await ed.evaluate(
        (el) =>
          (
            el as unknown as {
              getSession: () => {
                getDocument: () => {
                  crop: { rect: { x: number; y: number; width: number; height: number } };
                };
              };
            }
          )
            .getSession()
            .getDocument().crop.rect,
      );
      // Leave crop so the preview is the output, and read its far corner.
      await ed.locator('sealpixel-toolbar [data-tool="finetune"]').click();
      await settle(page);
      const alpha = await ed.locator('sealpixel-stage canvas').evaluate((e) => {
        const c = e as HTMLCanvasElement;
        const ctx = c.getContext('2d') as CanvasRenderingContext2D;
        return ctx.getImageData(c.width - 1, c.height - 1, 1, 1).data[3];
      });
      if (outside === 'forbid') {
        // The frame stopped at the turned image: short of the box, and the
        // output's far corner is a picture pixel.
        expect(rect.x + rect.width).toBeLessThan(0.99);
        expect(alpha).toBe(255);
      } else {
        // The frame reached the box's corner, which lies outside the turned
        // image, so the output's far corner is what fill painted: nothing.
        expect(rect.x + rect.width).toBeGreaterThan(0.99);
        expect(alpha).toBe(0);
      }
    });
  }

  // Both themes, because they carry different accents and only the dark one was
  // ever scanned: the playground and the demo default to it, so the light
  // theme's accent went unchecked and failed contrast against white at 4.29:1.
  for (const theme of ['dark', 'light'] as const) {
    test(`every tool panel passes an axe scan in the ${theme} theme`, async ({ page }) => {
      await loadFixture(page);
      await editor(page).evaluate((el, t) => el.setAttribute('theme', t), theme);
      const tools = await editor(page)
        .locator('sealpixel-toolbar [data-tool]')
        .evaluateAll((els) => els.map((e) => e.getAttribute('data-tool')));
      for (const tool of tools) {
        await editor(page).locator(`sealpixel-toolbar [data-tool="${tool}"]`).click();
        // Let the panel transition finish. Scanning mid-transition reads the
        // colours at an intermediate step and reports contrast that never
        // exists at rest.
        await settle(page);
        // The assist tool detects when it opens, and its button is disabled
        // for that time. The button fades back when the detection ends, at a
        // time that the session does not know. The wait below starts after it.
        await expect(
          editor(page).locator('sealpixel-button[data-action="detect"][disabled]'),
        ).toHaveCount(0);
        await page.waitForTimeout(400);
        const results = await new AxeBuilder({ page }).analyze();
        const serious = results.violations.filter(
          (v) => v.impact === 'serious' || v.impact === 'critical',
        );
        expect(
          serious.map(
            (v) => `${theme}/${tool}: ${v.id} ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
          ),
        ).toEqual([]);
      }
    });
  }

  test('download saves a PNG named after the source and hash', async ({ page }) => {
    await loadFixture(page);
    const downloadPromise = page.waitForEvent('download');
    await editor(page).locator('sealpixel-nav [part="download"]').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^landscape-[0-9a-f]{8}\.png$/);
  });

  test('has no serious accessibility violations', async ({ page }) => {
    await loadFixture(page);
    await editor(page).locator('sealpixel-toolbar [data-tool="finetune"]').click();
    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    );
    expect(
      serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
    ).toEqual([]);
  });

  for (const [name, viewport] of [
    ['mobile', { width: 390, height: 844 }],
    ['tablet', { width: 820, height: 1180 }],
    ['desktop', { width: 1280, height: 800 }],
  ] as const) {
    test(`renders at ${name} width`, async ({ page }, info) => {
      await page.setViewportSize(viewport);
      await loadFixture(page);
      await editor(page).locator('sealpixel-toolbar [data-tool="crop"]').click();
      await expect(editor(page).locator('sealpixel-toolbar')).toHaveAttribute(
        'orientation',
        name === 'mobile' ? 'horizontal' : 'vertical',
      );
      await page.screenshot({ path: info.outputPath(`editor-${name}-dark.png`) });
      await page.locator('#theme').selectOption('light');
      await page.screenshot({ path: info.outputPath(`editor-${name}-light.png`) });
      for (const theme of ['minimal', 'high-contrast']) {
        await page.evaluate(async (t) => {
          const css = await (await fetch(`/themes/${t}.css`)).text();
          const style = document.createElement('style');
          style.id = 'extra-theme';
          style.textContent = css;
          document.getElementById('extra-theme')?.remove();
          document.head.appendChild(style);
        }, theme);
        await page.screenshot({ path: info.outputPath(`editor-${name}-${theme}.png`) });
        await page.evaluate(() => document.getElementById('extra-theme')?.remove());
      }
    });
  }
});

test.describe('phone layout', () => {
  test('tools show one control at a time so the stage keeps most of the height', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loadFixture(page);
    const ed = editor(page);
    await ed.locator('sealpixel-toolbar [data-tool="finetune"]').click();
    // Chips plus a single dial instead of seven stacked controls.
    await expect(ed.locator('[data-chip]')).toHaveCount(7);
    await expect(ed.locator('sealpixel-slider')).toHaveCount(1);
    await ed.locator('[data-chip="contrast"]').click();
    await expect(ed.locator('sealpixel-slider[data-param="contrast"]')).toBeVisible();
    // The bottom sheet never takes more than about a third of the editor.
    const ratio = await ed.evaluate((el) => {
      const panel = el.shadowRoot?.querySelector('.panel') as HTMLElement;
      return panel.getBoundingClientRect().height / el.getBoundingClientRect().height;
    });
    expect(ratio).toBeLessThan(0.35);
    for (const tool of ['crop', 'redact', 'annotate', 'resize', 'filter']) {
      await ed.locator(`sealpixel-toolbar [data-tool="${tool}"]`).click();
      const r = await ed.evaluate((el) => {
        const panel = el.shadowRoot?.querySelector('.panel') as HTMLElement;
        return panel.getBoundingClientRect().height / el.getBoundingClientRect().height;
      });
      expect(r, tool).toBeLessThan(0.35);
    }
  });
});

test.describe('crop gizmo and crop context', () => {
  const stageSvg = (page: Page) => editor(page).locator('sealpixel-stage svg');
  const box = async (page: Page, selector: string) =>
    (await stageSvg(page).locator(selector).boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };

  test('the crop handles keep their size on screen from the first frame and after a resize', async ({
    page,
  }) => {
    await loadFixture(page);
    await editor(page).locator('sealpixel-toolbar [data-tool="crop"]').click();
    const corner = '[data-crop-handle="se"]';
    await expect(stageSvg(page).locator(corner)).toBeVisible();
    // An arm of 27 px and the 4 px of the other arm.
    await expect.poll(async () => (await box(page, corner)).width).toBeCloseTo(31, 0);
    await expect
      .poll(async () => (await box(page, '[data-crop-handle="n"]')).height)
      .toBeCloseTo(4, 0);
    await page.setViewportSize({ width: 900, height: 700 });
    await expect.poll(async () => (await box(page, corner)).width).toBeCloseTo(31, 0);
    await expect.poll(async () => (await box(page, corner)).height).toBeCloseTo(31, 0);
  });

  test('a drag shows the thirds and hides the handles; the labels give the size', async ({
    page,
  }) => {
    await loadFixture(page);
    await editor(page).locator('sealpixel-toolbar [data-tool="crop"]').click();
    const svg = stageSvg(page);
    await expect(svg.locator('[data-crop-handles]')).toBeVisible();
    // The whole image needs no size.
    await expect(svg.locator('[data-crop-label]')).toHaveCount(0);
    await expect(svg.locator('[data-crop-grid]')).toHaveCount(0);

    const se = await box(page, '[data-handle="se"]');
    await page.mouse.move(se.x + se.width / 2, se.y + se.height / 2);
    await page.mouse.down();
    await page.mouse.move(se.x - 90, se.y - 70, { steps: 8 });
    await expect(svg.locator('[data-crop-grid]')).toHaveCount(1);
    await expect(svg.locator('[data-crop-handles]')).toHaveCount(0);
    await expect(svg.locator('[data-crop-label]')).toHaveCount(2);
    await page.mouse.up();
    await expect(svg.locator('[data-crop-grid]')).toHaveCount(0);
    await expect(svg.locator('[data-crop-handles]')).toBeVisible();

    const rect = await editor(page).evaluate(
      (el) =>
        (
          el as unknown as {
            getSession: () => {
              getDocument: () => { crop: { rect: { width: number; height: number } } };
            };
          }
        )
          .getSession()
          .getDocument().crop.rect,
    );
    await expect(svg.locator('[data-crop-label="width"] text')).toHaveText(
      `${Math.round(rect.width * 120)} px`,
    );
    await expect(svg.locator('[data-crop-label="height"] text')).toHaveText(
      `${Math.round(rect.height * 80)} px`,
    );
  });

  test('an edge takes a drag along its whole length', async ({ page }) => {
    await loadFixture(page);
    await editor(page).locator('sealpixel-toolbar [data-tool="crop"]').click();
    const frame = () => box(page, '[data-handle="move"]');
    const before = await frame();
    // A quarter of the way along the right edge, far from its bar.
    const px = before.x + before.width;
    const py = before.y + before.height / 4;
    await page.mouse.move(px, py);
    await page.mouse.down();
    await page.mouse.move(px - 80, py + 30, { steps: 6 });
    await page.mouse.up();
    const after = await frame();
    expect(after.width).toBeCloseTo(before.width - 80, 0);
    expect(after.height).toBeCloseTo(before.height, 0);
    expect(after.x).toBeCloseTo(before.x, 0);
  });

  test('a redaction can be resized by a handle and turned, and the turn is a rect with a rotation', async ({
    page,
  }) => {
    await loadFixture(page);
    const ed = editor(page);
    await ed.locator('sealpixel-toolbar [data-tool="redact"]').click();
    const canvas = ed.locator('sealpixel-stage svg [data-canvas]');
    const box = (await canvas.boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    // A rectangle in the middle third: room to grow and to turn.
    await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.4);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6, { steps: 6 });
    await page.mouse.up();
    const region = () =>
      ed.evaluate(
        (el) =>
          (
            el as unknown as {
              getSession: () => {
                getDocument: () => {
                  redact: {
                    regions: {
                      region: {
                        kind: string;
                        rect?: { width: number; height: number; x: number; y: number };
                        rotation?: number;
                        points?: [number, number][];
                      };
                    }[];
                  };
                };
              };
            }
          )
            .getSession()
            .getDocument().redact.regions[0]?.region,
      );
    const drawn = await region();
    expect(drawn?.kind).toBe('rect');

    // The south-east handle grows the rectangle; it stays a rect.
    const se = ed.locator('sealpixel-stage svg [data-handle="se"]');
    const sb = (await se.boundingBox()) as { x: number; y: number; width: number; height: number };
    await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
    await page.mouse.down();
    await page.mouse.move(sb.x + sb.width / 2 + 40, sb.y + sb.height / 2 + 30, { steps: 5 });
    await page.mouse.up();
    const grown = await region();
    expect(grown?.kind).toBe('rect');
    expect(grown?.rect?.width).toBeGreaterThan(drawn?.rect?.width ?? 1);
    expect(grown?.rect?.height).toBeGreaterThan(drawn?.rect?.height ?? 1);
    expect(grown?.rect?.x).toBeCloseTo(drawn?.rect?.x ?? -1, 6);

    // The turn handle below the box turns it about its centre: the op writes
    // the same rect with a rotation, so the centre stays where it was.
    const knob = ed.locator('sealpixel-stage svg [data-handle="rotate"]');
    const kb = (await knob.boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    await page.mouse.move(kb.x + kb.width / 2, kb.y + kb.height / 2);
    await page.mouse.down();
    await page.mouse.move(kb.x + kb.width / 2 + 60, kb.y + kb.height / 2 - 20, { steps: 6 });
    await page.mouse.up();
    const turned = await region();
    expect(turned?.kind).toBe('rect');
    expect(turned?.points).toBeUndefined();
    expect(Math.abs(turned?.rotation ?? 0)).toBeGreaterThan(0.1);
    expect(turned?.rect?.width).toBeCloseTo(grown?.rect?.width ?? 0, 6);
    expect(turned?.rect?.height).toBeCloseTo(grown?.rect?.height ?? 0, 6);
    expect(turned?.rect?.x).toBeCloseTo(grown?.rect?.x ?? 0, 6);
    expect(turned?.rect?.y).toBeCloseTo(grown?.rect?.y ?? 0, 6);
    // The last op in the log is the update that wrote the turned rect.
    const last = await ed.evaluate((el) =>
      (el as unknown as { getSession: () => { getEditLog: () => { log: { ops: unknown[] } } } })
        .getSession()
        .getEditLog()
        .log.ops.at(-1),
    );
    expect(last).toMatchObject({ type: 'redact.update', region: turned });
    // Three operations in the log: add, update, update.
    await expect(ed.locator('sealpixel-nav input[type="range"]')).toHaveValue('3');
    // The overlay draws the rect turned by the same angle.
    await expect(ed.locator('sealpixel-stage svg rect[data-region]')).toHaveAttribute(
      'transform',
      /^rotate\(/,
    );

    // Pushed into the corner, the turned region moves as one body: it stops
    // where a turned corner reaches the edge, with its size and turn kept.
    const body = ed.locator('sealpixel-stage svg [data-region]');
    const bb = (await body.boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await page.mouse.down();
    await page.mouse.move(bb.x + bb.width / 2 + box.width, bb.y + bb.height / 2 + box.height, {
      steps: 8,
    });
    await page.mouse.up();
    const pushed = await region();
    expect(pushed?.kind).toBe('rect');
    expect(pushed?.rotation).toBe(turned?.rotation);
    expect(pushed?.rect?.width).toBe(turned?.rect?.width);
    expect(pushed?.rect?.height).toBe(turned?.rect?.height);
    // The turned corners, in stage pixels: the lowest and the rightmost reach the edge.
    const r = pushed?.rect ?? { x: 0, y: 0, width: 0, height: 0 };
    const [cos, sin] = [Math.cos(pushed?.rotation ?? 0), Math.sin(pushed?.rotation ?? 0)];
    const [cx, cy] = [(r.x + r.width / 2) * box.width, (r.y + r.height / 2) * box.height];
    const [hw, hh] = [(r.width * box.width) / 2, (r.height * box.height) / 2];
    const ends = [
      [-hw, -hh],
      [hw, -hh],
      [hw, hh],
      [-hw, hh],
    ].map(([x, y]) => [cx + x * cos - y * sin, cy + x * sin + y * cos] as const);
    expect(Math.max(...ends.map((p) => p[0])) / box.width).toBeCloseTo(1, 3);
    expect(Math.max(...ends.map((p) => p[1])) / box.height).toBeCloseTo(1, 3);
    await expect(ed.locator('sealpixel-nav input[type="range"]')).toHaveValue('4');
  });

  test('the ellipse button draws an ellipse region', async ({ page }) => {
    await loadFixture(page);
    const ed = editor(page);
    await ed.locator('sealpixel-toolbar [data-tool="redact"]').click();
    await ed.locator('[data-shape="ellipse"]').click();
    await expect(ed.locator('[data-shape="ellipse"]')).toHaveJSProperty('pressed', true);
    const box = (await ed.locator('sealpixel-stage svg [data-canvas]').boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.7, { steps: 6 });
    await page.mouse.up();
    await expect(ed.locator('sealpixel-nav input[type="range"]')).toHaveValue('1');
    await expect(ed.locator('sealpixel-stage svg ellipse[data-region]')).toHaveCount(1);
    const added = await ed.evaluate(
      (el) =>
        (el as unknown as { getSession: () => { getEditLog: () => { log: { ops: unknown[] } } } })
          .getSession()
          .getEditLog().log.ops[0],
    );
    expect(added).toMatchObject({
      type: 'redact.add',
      region: {
        kind: 'ellipse',
        rect: {
          x: expect.closeTo(0.2, 1),
          y: expect.closeTo(0.2, 1),
          width: expect.closeTo(0.4, 1),
          height: expect.closeTo(0.5, 1),
        },
      },
    });
    // The new ellipse has focus and the keyboard moves it, as for every shape.
    const ellipse = ed.locator('sealpixel-stage svg ellipse[data-region]');
    await expect(ellipse).toBeFocused();
    await expect(ellipse).toHaveAttribute('role', 'button');
    await page.keyboard.press('ArrowRight');
    await expect(ed.locator('sealpixel-nav input[type="range"]')).toHaveValue('2');
  });

  test('the soft-edge slider sets the feather of the selected region and of new ones', async ({
    page,
  }) => {
    await loadFixture(page);
    const ed = editor(page);
    await ed.locator('sealpixel-toolbar [data-tool="redact"]').click();
    const slider = ed.locator('sealpixel-slider[data-param="feather"] input');
    await expect(slider).toHaveValue('0');
    const box = (await ed.locator('sealpixel-stage svg [data-canvas]').boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    const drawAt = async (fx: number) => {
      await page.mouse.move(box.x + box.width * fx, box.y + box.height * 0.2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * (fx + 0.2), box.y + box.height * 0.5, {
        steps: 4,
      });
      await page.mouse.up();
    };
    const ops = () =>
      ed.evaluate(
        (el) =>
          (
            el as unknown as {
              getSession: () => { getEditLog: () => { log: { ops: Record<string, unknown>[] } } };
            }
          )
            .getSession()
            .getEditLog().log.ops,
      );
    await drawAt(0.1);
    expect((await ops())[0]).not.toHaveProperty('feather');
    // The new region is selected: the slider writes its soft edge.
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await expect(ed.locator('sealpixel-nav input[type="range"]')).toHaveValue('2');
    // An arrow moves a hundredth of the range, rounded to the step.
    const picked = Number(await slider.inputValue());
    expect(picked).toBe(5);
    expect((await ops())[1]).toMatchObject({ type: 'redact.update', feather: picked });
    // The pick carries over to the next region.
    await drawAt(0.6);
    expect((await ops())[2]).toMatchObject({ type: 'redact.add', feather: picked });

    // A fresh editor: `featherRange` bounds the slider, and `feather: false` hides it.
    await loadFixture(page);
    await ed.evaluate((el) => {
      (el as unknown as { pluginOptions: unknown }).pluginOptions = {
        redact: { featherRange: { min: 0, max: 24, step: 2 }, defaultFeather: 4 },
      };
    });
    await expect(ed.locator('sealpixel-stage canvas')).toBeVisible();
    await ed.locator('sealpixel-toolbar [data-tool="redact"]').click();
    await expect(slider).toHaveAttribute('max', '24');
    await expect(slider).toHaveValue('4');
    await ed.evaluate((el) => {
      (el as unknown as { pluginOptions: unknown }).pluginOptions = { redact: { feather: false } };
    });
    await expect(ed.locator('sealpixel-stage canvas')).toBeVisible();
    await ed.locator('sealpixel-toolbar [data-tool="redact"]').click();
    await expect(ed.locator('[data-shape="rect"]')).toBeVisible();
    await expect(ed.locator('sealpixel-slider[data-param="feather"]')).toHaveCount(0);
  });

  test('an annotation can be resized and turned by handles, and an arrow moves by its end', async ({
    page,
  }) => {
    await loadFixture(page);
    const ed = editor(page);
    await ed.locator('sealpixel-toolbar [data-tool="annotate"]').click();
    const canvas = ed.locator('sealpixel-stage svg [data-canvas]');
    const box = (await canvas.boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    const drag = async (x0: number, y0: number, x1: number, y1: number) => {
      await page.mouse.move(box.x + box.width * x0, box.y + box.height * y0);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * x1, box.y + box.height * y1, { steps: 6 });
      await page.mouse.up();
    };
    type Shape = {
      kind: string;
      rect?: { x: number; y: number; width: number; height: number };
      rotation?: number;
      from?: [number, number];
      to?: [number, number];
    };
    const shape = (i: number) =>
      ed.evaluate(
        (el, i) =>
          (
            el as unknown as {
              getSession: () => { getDocument: () => { annotate: { shapes: { shape: Shape }[] } } };
            }
          )
            .getSession()
            .getDocument().annotate.shapes[i]?.shape,
        i,
      );
    const byHandle = async (id: string, dx: number, dy: number) => {
      const h = ed.locator(`sealpixel-stage svg [data-handle="${id}"]`);
      const b = (await h.boundingBox()) as { x: number; y: number; width: number; height: number };
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, { steps: 5 });
      await page.mouse.up();
    };
    await drag(0.3, 0.3, 0.6, 0.55);
    const drawn = (await shape(0)) as Shape;
    expect(drawn.kind).toBe('rect');
    expect(drawn.rotation).toBeUndefined();

    // The south-east handle grows the rectangle; the rectangle stays unturned.
    await byHandle('se', 40, 30);
    const grown = (await shape(0)) as Shape;
    expect(grown.rect?.width).toBeGreaterThan(drawn.rect?.width ?? 1);
    expect(grown.rect?.height).toBeGreaterThan(drawn.rect?.height ?? 1);
    expect(grown.rect?.x).toBeCloseTo(drawn.rect?.x ?? -1, 6);
    expect(grown.rotation).toBeUndefined();

    // The knob below turns it about its centre: the rect keeps its centre and
    // its size, and carries a rotation.
    await byHandle('rotate', 60, -20);
    const turned = (await shape(0)) as Shape;
    expect(turned.rotation ?? 0).not.toBe(0);
    expect(turned.rect?.width).toBeCloseTo(grown.rect?.width ?? 0, 6);
    expect(turned.rect?.height).toBeCloseTo(grown.rect?.height ?? 0, 6);
    expect(turned.rect?.x).toBeCloseTo(grown.rect?.x ?? 0, 6);
    expect(turned.rect?.y).toBeCloseTo(grown.rect?.y ?? 0, 6);
    // The gizmo turns with it.
    await expect(ed.locator('sealpixel-stage svg rect[data-shape]')).toHaveAttribute(
      'transform',
      /rotate\(/,
    );

    // Pushed into the corner, the turned rect moves as one body: same size,
    // same rotation, and its corners stop at the edge instead of its rect.
    const body = ed.locator('sealpixel-stage svg rect[data-shape]');
    const bb = (await body.boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await page.mouse.down();
    await page.mouse.move(bb.x + bb.width / 2 + box.width, bb.y + bb.height / 2 + box.height, {
      steps: 8,
    });
    await page.mouse.up();
    const pushed = (await shape(0)) as Shape;
    expect(pushed.rotation).toBeCloseTo(turned.rotation ?? 0, 9);
    expect(pushed.rect?.width).toBeCloseTo(turned.rect?.width ?? 0, 9);
    expect(pushed.rect?.height).toBeCloseTo(turned.rect?.height ?? 0, 9);
    const r = pushed.rect as { x: number; y: number; width: number; height: number };
    const rot = pushed.rotation ?? 0;
    const cx = r.x + r.width / 2;
    const cy = r.y + r.height / 2;
    const far = Math.max(
      ...[-1, 1].flatMap((sx) =>
        [-1, 1].map((sy) => {
          const lx = (sx * r.width * box.width) / 2;
          const ly = (sy * r.height * box.height) / 2;
          return (cx * box.width + lx * Math.cos(rot) - ly * Math.sin(rot)) / box.width;
        }),
      ),
    );
    expect(far).toBeCloseTo(1, 4);
    expect(cx).toBeLessThan(1 - r.width / 2 + 1e-9);

    // An arrow has a handle at each end; the far end moves alone.
    await ed.locator('[data-kind="arrow"]').click();
    await drag(0.9, 0.9, 0.7, 0.7);
    const arrow = (await shape(1)) as Shape;
    expect(arrow.kind).toBe('arrow');
    await byHandle('to', -60, -40);
    const moved = (await shape(1)) as Shape;
    expect(moved.from).toEqual(arrow.from);
    expect(moved.to?.[0]).toBeLessThan(arrow.to?.[0] ?? 0);
    expect(moved.to?.[1]).toBeLessThan(arrow.to?.[1] ?? 0);
    // Six operations in the log: add, update, update, update, add, update.
    await expect(ed.locator('sealpixel-nav input[type="range"]')).toHaveValue('6');
  });

  test('redact and annotate show the cropped image, not the source', async ({ page }) => {
    await loadFixture(page);
    const ed = editor(page);
    const clip = () =>
      ed.locator('sealpixel-stage canvas').evaluate((e) => getComputedStyle(e).clipPath);
    await ed.evaluate((el) =>
      (el as unknown as { getSession: () => { dispatch: (op: unknown) => void } })
        .getSession()
        .dispatch({
          type: 'crop.set',
          id: 'crop-1',
          rect: { x: 0.2, y: 0.1, width: 0.5, height: 0.6 },
        }),
    );
    // Both render the image before crop and resize, because that is the space
    // their shapes live in, and both clip it to what the crop keeps: a 120 by
    // 80 source cropped to half its width is 60 px of picture.
    await ed.locator('sealpixel-toolbar [data-tool="redact"]').click();
    await expect.poll(clip).toMatch(/^path\(/);
    expect(await clip()).toBe('path("M 24 8 L 84 8 L 84 56 L 24 56 Z")');
    await ed.locator('sealpixel-toolbar [data-tool="annotate"]').click();
    await expect.poll(clip).toBe('path("M 24 8 L 84 8 L 84 56 L 24 56 Z")');

    // No crop, nothing to clip.
    await ed.locator('sealpixel-toolbar [data-tool="crop"]').click();
    await ed.locator('[data-action="reset"]').click();
    await ed.locator('sealpixel-toolbar [data-tool="annotate"]').click();
    await expect.poll(clip).toBe('none');
  });
});

test.describe('plugin options', () => {
  test('a tool with nothing to configure gets no settings bar', async ({ page }) => {
    await loadFixture(page);
    const ed = editor(page);
    const panel = ed.locator('[part="panel"]');
    const panelHeight = () => panel.evaluate((el) => Math.round(el.getBoundingClientRect().height));
    const stageHeight = () =>
      ed.locator('sealpixel-stage').evaluate((el) => Math.round(el.getBoundingClientRect().height));

    await ed.locator('sealpixel-toolbar [data-tool="crop"]').click();
    await settle(page);
    const withControls = await panelHeight();
    expect(withControls).toBeGreaterThan(0);
    const stageWithBar = await stageHeight();

    // Crop with every control switched off still renders its wrappers, so the
    // bar is not :empty — it just holds nothing. That combination cost the
    // landing page's avatar card 240px against a 178px stage.
    await ed.evaluate((el) => {
      (el as unknown as { pluginOptions: unknown }).pluginOptions = {
        crop: {
          rotation: false,
          flip: false,
          reset: false,
          shape: 'circle',
          aspects: [{ label: 'crop.aspect.square', value: 1 }],
          defaultAspect: 1,
          enforce: true,
        },
        finetune: { controls: ['brightness'] },
      };
    });
    await expect(ed.locator('sealpixel-stage canvas')).toBeVisible();
    await ed.locator('sealpixel-toolbar [data-tool="crop"]').click();
    await settle(page);
    await expect(panel).toHaveAttribute('data-empty', '');
    expect(await panelHeight()).toBe(0);
    expect(await stageHeight()).toBeGreaterThan(stageWithBar);

    // Finetune still has a slider, so its bar comes back.
    await ed.locator('sealpixel-toolbar [data-tool="finetune"]').click();
    await settle(page);
    await expect(panel).not.toHaveAttribute('data-empty', '');
    expect(await panelHeight()).toBeGreaterThan(0);
  });

  test('the active crop tool still shows the whole image after pluginOptions change', async ({
    page,
  }) => {
    await loadFixture(page);
    const ed = editor(page);
    await ed.locator('sealpixel-toolbar [data-tool="crop"]').click();
    await settle(page);

    // New options give the editor a new session. The crop tool stays active,
    // so it must show the uncropped image on that session too.
    await ed.evaluate((el) => {
      (el as unknown as { pluginOptions: unknown }).pluginOptions = {
        finetune: { controls: ['brightness'] },
      };
    });
    await expect(ed.locator('sealpixel-nav [part="dimensions"]')).toHaveText(/Output 120 by 80/);
    await ed.evaluate((el) =>
      (el as unknown as { getSession: () => { dispatch: (op: unknown) => void } })
        .getSession()
        .dispatch({
          type: 'crop.set',
          id: 't-crop',
          rect: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
          rotation: 0,
        }),
    );
    await settle(page);
    const view = () =>
      ed.evaluate((el) => {
        const preview = (
          el as unknown as {
            getSession: () => {
              getState: () => {
                preview: {
                  geometry: { logicalOut: { width: number } };
                  viewGeometry: { logicalOut: { width: number } };
                } | null;
              };
            };
          }
        )
          .getSession()
          .getState().preview;
        return preview
          ? {
              output: preview.geometry.logicalOut.width,
              shown: preview.viewGeometry.logicalOut.width,
            }
          : null;
      });
    await expect.poll(view).toEqual({ output: 60, shown: 120 });
  });

  test('pluginOptions reshape the tools and violations surface as a toast', async ({ page }) => {
    await loadFixture(page);
    const ed = editor(page);
    await ed.evaluate((el) => {
      (el as unknown as { pluginOptions: unknown }).pluginOptions = {
        filter: {
          presets: [
            'grayscale',
            {
              name: 'brand',
              label: 'Brand',
              matrix: [
                [1, 0, 0, 0, 0],
                [0, 1, 0, 0, 0],
                [0, 0, 1, 0, 0],
                [0, 0, 0, 1, 0],
              ],
            },
          ],
          strength: false,
          enforce: true,
        },
        crop: {
          rotation: false,
          flip: false,
          aspects: [{ label: 'crop.aspect.square', value: 1 }],
        },
        finetune: { controls: ['brightness', 'contrast'] },
      };
    });
    // The session is recreated with the configured plugins; the fixture reloads.
    await expect(ed.locator('sealpixel-stage canvas')).toBeVisible();
    await ed.locator('sealpixel-toolbar [data-tool="filter"]').click();
    await expect(ed.locator('[data-preset]')).toHaveCount(3); // none + grayscale + brand
    await expect(ed.locator('[data-preset="brand"]')).toHaveText('Brand');
    await expect(ed.locator('sealpixel-slider[data-param="strength"]')).toHaveCount(0);
    await ed.locator('[data-preset="brand"]').click();
    await expect(ed.locator('sealpixel-nav input[type="range"]')).toHaveValue('1');
    await ed.locator('sealpixel-toolbar [data-tool="crop"]').click();
    await expect(ed.locator('[data-action="rotate-left"]')).toHaveCount(0);
    await expect(ed.locator('[data-action="flip-x"]')).toHaveCount(0);
    await expect(ed.locator('select[data-field="aspect"] option')).toHaveCount(1);
    await ed.locator('sealpixel-toolbar [data-tool="finetune"]').click();
    // Two configured controls: two chips, and the one dial the bar shows.
    await expect(ed.locator('[data-chip]')).toHaveCount(2);
    await expect(ed.locator('sealpixel-slider')).toHaveCount(1);
    // A forbidden op from a script is refused with a toast, and the log stays as it was.
    await ed.evaluate((el) => {
      const editor = el as unknown as {
        getSession: () => { dispatch: (op: unknown) => void };
      };
      try {
        editor.getSession().dispatch({ type: 'filter.set', id: 'x', preset: 'sepia' });
      } catch (e) {
        (window as unknown as { __violation: string }).__violation = String((e as Error).message);
      }
    });
    expect(
      await page.evaluate(() => (window as unknown as { __violation: string }).__violation),
    ).toMatch(/not offered/);
    await expect(ed.locator('sealpixel-nav input[type="range"]')).toHaveValue('1');
  });
});

test.describe('download button configuration', () => {
  test('download-label renames the button and show-download="never" removes it', async ({
    page,
  }) => {
    await loadFixture(page);
    const ed = editor(page);
    await expect(ed.locator('sealpixel-nav [part="download"]')).toContainText('Download');
    await ed.evaluate((el) => el.setAttribute('download-label', 'Save avatar'));
    await expect(ed.locator('sealpixel-nav [part="download"]')).toContainText('Save avatar');
    await expect(ed.locator('sealpixel-nav [part="download"]')).toHaveJSProperty(
      'label',
      'Save avatar',
    );
    await ed.evaluate((el) => el.setAttribute('show-download', 'never'));
    await expect(ed.locator('sealpixel-nav [part="download"]')).toHaveCount(0);
    await ed.evaluate((el) => el.setAttribute('show-download', 'always'));
    await expect(ed.locator('sealpixel-nav [part="download"]')).toHaveCount(1);
  });

  test('limits decides whether the image is resident, and Download follows', async ({ page }) => {
    await page.goto('/?restore=0');
    const ed = editor(page);
    const resident = () =>
      ed.evaluate(
        (el) =>
          (el as unknown as { getSession: () => { getState: () => { resident: boolean } } })
            .getSession()
            .getState().resident,
      );
    // Above the megapixel limit the default worker keeps only the working copy.
    await ed.evaluate((el) => el.setAttribute('limits', '{"maxClientMegapixels":0.001}'));
    await page.getByRole('button', { name: 'Load fixture' }).click();
    await expect(ed.locator('sealpixel-stage canvas')).toBeVisible();
    await settle(page);
    expect(await resident()).toBe(false);
    await expect(ed.locator('sealpixel-nav [part="download"] button')).toBeDisabled();
    // Raising the limit rebuilds the session and reloads the image into it.
    await ed.evaluate((el) => {
      (el as unknown as { limits: unknown }).limits = { maxClientMegapixels: 100 };
    });
    await expect(ed.locator('sealpixel-nav [part="download"] button')).toBeEnabled();
    expect(await resident()).toBe(true);
    await expect(ed).toHaveJSProperty('limits', { maxClientMegapixels: 100 });
  });
});

test.describe('history configuration', () => {
  test('show-history hides the timeline or all history controls and the shortcuts', async ({
    page,
  }) => {
    await loadFixture(page);
    const ed = editor(page);
    const nav = ed.locator('sealpixel-nav');
    await expect(nav.locator('[part="undo"]')).toHaveCount(1);
    await expect(nav.locator('[part="history"]')).toHaveCount(1);
    await ed.evaluate((el) => el.setAttribute('show-history', 'buttons'));
    await expect(nav.locator('[part="history"]')).toHaveCount(0);
    await expect(nav.locator('[part="undo"]')).toHaveCount(1);
    await expect(nav.locator('[part="redo"]')).toHaveCount(1);
    await ed.evaluate((el) => el.setAttribute('show-history', 'none'));
    await expect(nav.locator('[part="undo"]')).toHaveCount(0);
    await expect(nav.locator('[part="redo"]')).toHaveCount(0);
    await expect(nav.locator('[part="history"]')).toHaveCount(0);
    // Dispatch an edit, then try the undo shortcut: the history index must not move.
    await ed.evaluate((el) =>
      (el as unknown as { getSession: () => { dispatch: (op: unknown) => void } })
        .getSession()
        .dispatch({ type: 'finetune.set', id: 'h1', params: { brightness: 0.2 } }),
    );
    const index = () =>
      ed.evaluate(
        (el) => (el as unknown as { getEditLog(): { index: number } }).getEditLog().index,
      );
    await expect.poll(index).toBe(1);
    await ed.focus();
    await page.keyboard.press('ControlOrMeta+z');
    await page.waitForTimeout(150);
    expect(await index()).toBe(1);
    await ed.evaluate((el) => el.setAttribute('show-history', 'all'));
    await expect(nav.locator('[part="history"]')).toHaveCount(1);
    await ed.focus();
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(index).toBe(0);
  });
});

test.describe('stage view', () => {
  const stageBox = async (page: Page) =>
    (await editor(page).locator('sealpixel-stage').boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
  const canvasBox = async (page: Page) =>
    (await editor(page).locator('sealpixel-stage canvas').boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };

  test('the image cannot be dragged out of view and a double tap or the zoom badge fits it', async ({
    page,
  }) => {
    await loadFixture(page);
    await editor(page).locator('sealpixel-toolbar [data-tool="finetune"]').click();
    const stage = await stageBox(page);
    const badge = editor(page).locator('sealpixel-stage [part="status"]');
    const fitted = await badge.textContent();
    await expect(badge).toBeDisabled();

    // Drag far to the bottom right: the image stops at the view edge.
    await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
    await page.mouse.down();
    await page.mouse.move(stage.x + stage.width + 900, stage.y + stage.height + 900, { steps: 8 });
    await page.mouse.up();
    let c = await canvasBox(page);
    expect(c.x + c.width).toBeLessThanOrEqual(stage.x + stage.width + 1);
    expect(c.y + c.height).toBeLessThanOrEqual(stage.y + stage.height + 1);
    expect(c.x).toBeGreaterThan(stage.x);

    // While the image fits, a plain wheel leaves the stage alone (the page scrolls).
    await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
    await page.mouse.wheel(0, 240);
    await page.waitForTimeout(100);
    const after = await canvasBox(page);
    expect(after.x).toBe(c.x);
    expect(after.y).toBe(c.y);

    // Ctrl+wheel zooms in; now the image overflows and a plain wheel pans it, bounded.
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -600);
    await page.keyboard.up('Control');
    await expect(badge).toBeEnabled();
    c = await canvasBox(page);
    expect(c.width).toBeGreaterThan(stage.width);
    expect(c.x).toBeLessThanOrEqual(stage.x + 1);
    expect(c.x + c.width).toBeGreaterThanOrEqual(stage.x + stage.width - 1);
    await page.mouse.wheel(0, 5000);
    await page.waitForTimeout(100);
    c = await canvasBox(page);
    expect(c.y + c.height).toBeGreaterThanOrEqual(stage.y + stage.height - 1);

    // The zoom badge fits the image again.
    await badge.click();
    await expect(badge).toHaveText(fitted as string);
    await expect(badge).toBeDisabled();

    // Zoom once more, then double-click the stage to fit.
    await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -600);
    await page.keyboard.up('Control');
    await expect(badge).toBeEnabled();
    await page.mouse.dblclick(stage.x + 12, stage.y + stage.height - 60);
    await expect(badge).toHaveText(fitted as string);
  });

  test('switching tools keeps the source region and its size on screen', async ({ page }) => {
    // The steady view is kept only while it fits; a small stage would refit instead.
    // A fixed, generous viewport makes the precondition hold on every runner.
    await page.setViewportSize({ width: 2200, height: 1100 });
    await loadFixture(page);
    const stage = await stageBox(page);
    const badge = editor(page).locator('sealpixel-stage [part="status"]');
    const uncropped = await canvasBox(page);
    // Crop to the centre quarter; the default preview then shows 60×40 of the 120×80 source.
    await editor(page).evaluate((el) =>
      (el as unknown as { getSession: () => { dispatch: (op: unknown) => void } })
        .getSession()
        .dispatch({
          type: 'crop.set',
          id: 'c1',
          rect: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
        }),
    );
    await editor(page).locator('sealpixel-toolbar [data-tool="finetune"]').click();
    await expect(editor(page).locator('sealpixel-nav [part="dimensions"]')).toHaveText(
      /Output 60 by 40/,
    );
    // The dimensions text and the canvas size come from the same preview, but the
    // stage lays out a moment later; wait for the canvas to show the cropped view.
    await expect
      .poll(async () => (await canvasBox(page)).width)
      .toBeLessThan(uncropped.width * 0.75);
    const cropped = await canvasBox(page);
    const zoom = await badge.textContent();
    // Precondition for the steady view: the uncropped image at this zoom fits the stage.
    expect(stage.width).toBeGreaterThan(cropped.width * 2 + 24);
    expect(stage.height).toBeGreaterThan(cropped.height * 2 + 24);

    // Redact shows the uncropped source: same zoom, and the cropped quarter stays where it was.
    await editor(page).locator('sealpixel-toolbar [data-tool="redact"]').click();
    // The poll reports the whole view state so a failure on another platform explains itself.
    await expect
      .poll(
        async () => {
          const c = await canvasBox(page);
          const dims = await editor(page)
            .locator('sealpixel-nav [part="dimensions"]')
            .textContent();
          const z = await badge.textContent();
          const ok = c.width > cropped.width * 1.9;
          return ok
            ? 'ok'
            : `canvas ${c.width}x${c.height} at ${c.x},${c.y}; zoom ${z}; ${dims}; stage ${stage.width}x${stage.height}; cropped ${cropped.width}x${cropped.height}`;
        },
        { timeout: 15_000 },
      )
      .toBe('ok');
    const full = await canvasBox(page);
    await expect(badge).toHaveText(zoom as string);
    expect(full.x + full.width * 0.25).toBeCloseTo(cropped.x, 0);
    expect(full.y + full.height * 0.25).toBeCloseTo(cropped.y, 0);

    // Zoom in on the source view, then go back: the view is preserved, not refitted.
    await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -400);
    await page.keyboard.up('Control');
    const zoomed = await badge.textContent();
    expect(zoomed).not.toBe(zoom);
    await editor(page).locator('sealpixel-toolbar [data-tool="finetune"]').click();
    await expect(editor(page).locator('sealpixel-nav [part="dimensions"]')).toHaveText(
      /Output 60 by 40/,
    );
    await expect(badge).toHaveText(zoomed as string);
  });
});

test.describe('settings bar at phone width', () => {
  test.use({ viewport: { width: 393, height: 852 } });

  test('no tool has its settings covered, whatever typography the host sets', async ({ page }) => {
    await loadFixture(page);
    const ed = editor(page);
    // `line-height` is inherited, so it crosses the shadow boundary and the
    // host page decides how tall these controls are. A page with generous
    // typography — the landing page is one — pushed crop, finetune and
    // annotate past the bar's fixed height on a real iPhone. Nothing scrolled:
    // a fixed-height wrapping flex box has no scrollable cross-axis overflow,
    // so the sticky choice row was dragged up over the settings instead, and
    // the colour swatch ended up half hidden behind the shapes.
    //
    // No constant can be right for every host page, which is why the bar
    // measures its content. This stands in for such a page.
    await ed.evaluate((el) => {
      (el as HTMLElement).style.lineHeight = '2.2';
    });

    const tools = await ed
      .locator('sealpixel-toolbar [data-tool]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-tool') ?? ''));
    expect(tools.length).toBeGreaterThan(5);

    const covered: string[] = [];
    for (const tool of tools) {
      await ed.locator(`sealpixel-toolbar [data-tool="${tool}"]`).click();
      await settle(page);
      const overlap = await ed.evaluate((el) => {
        const root = (el as HTMLElement & { shadowRoot: ShadowRoot }).shadowRoot;
        const panel = root.querySelector('[part="panel"]') as HTMLElement;
        const choice = panel.querySelector('.choice') as HTMLElement | null;
        const settings = [...panel.children].filter((n) => !n.classList.contains('choice'));
        if (!choice || settings.length === 0) return 0;
        // The choice row is sticky and paints over what is behind it, so a
        // settings block reaching past its top edge is a hidden block.
        return Math.round(
          Math.max(...settings.map((n) => n.getBoundingClientRect().bottom)) -
            choice.getBoundingClientRect().top,
        );
      });
      if (overlap > 0) covered.push(`${tool} by ${overlap}px`);
    }
    expect(covered).toEqual([]);
  });
});

test.describe('stage keyboard', () => {
  type Box = { x: number; y: number; width: number; height: number };
  const history = (page: Page) => editor(page).locator('sealpixel-nav input[type="range"]');
  const openTool = async (page: Page, tool: string) => {
    await editor(page).locator(`sealpixel-toolbar [data-tool="${tool}"]`).click();
    const canvas = editor(page).locator('sealpixel-stage svg [data-canvas]');
    await expect(canvas).toBeVisible();
    const box = (await canvas.boundingBox()) as Box;
    return async (x0: number, y0: number, x1: number, y1: number) => {
      await page.mouse.move(box.x + box.width * x0, box.y + box.height * y0);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * x1, box.y + box.height * y1, { steps: 6 });
      await page.mouse.up();
    };
  };
  /** The computed stroke of the element and what the focus token resolves to on the same page. */
  const strokeAndFocus = (el: Element) => {
    const cs = getComputedStyle(el);
    const probe = document.createElement('span');
    probe.style.color = cs.getPropertyValue('--sealpixel-color-focus').trim();
    document.body.append(probe);
    const focus = getComputedStyle(probe).color;
    probe.remove();
    return { stroke: cs.stroke, focus };
  };

  test('a drawn region takes focus; arrows move it, Escape deselects, Delete removes it', async ({
    page,
  }) => {
    await loadFixture(page);
    const draw = await openTool(page, 'redact');
    await draw(0.2, 0.2, 0.5, 0.6);
    await expect(history(page)).toHaveValue('1');
    const region = editor(page).locator('sealpixel-stage svg [data-region]');
    await expect(region).toBeFocused();
    await expect(region).toHaveAttribute('aria-pressed', 'true');
    const start = (await region.boundingBox()) as Box;

    // A tap is one update: five taps, five ops, five screen pixels.
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
    await expect(history(page)).toHaveValue('6');
    const tapped = (await region.boundingBox()) as Box;
    expect(Math.abs(tapped.x - start.x - 5)).toBeLessThanOrEqual(1);
    expect(Math.abs(tapped.y - start.y)).toBeLessThanOrEqual(1);

    // A held key moves the preview; the release writes the update.
    await page.keyboard.down('ArrowRight');
    await expect
      .poll(async () => ((await region.boundingBox()) as Box).x - tapped.x)
      .toBeGreaterThan(0.5);
    await expect(history(page)).toHaveValue('6');
    await page.keyboard.up('ArrowRight');
    await expect(history(page)).toHaveValue('7');

    // Alt, Ctrl and Meta with an arrow are not a nudge.
    await page.keyboard.press('Alt+ArrowDown');
    await expect(history(page)).toHaveValue('7');

    // Shift steps ten pixels.
    const before = (await region.boundingBox()) as Box;
    await page.keyboard.press('Shift+ArrowDown');
    await expect(history(page)).toHaveValue('8');
    const shifted = (await region.boundingBox()) as Box;
    expect(Math.abs(shifted.y - before.y - 10)).toBeLessThanOrEqual(1);

    // Escape deselects and keeps focus, so Enter selects again.
    await page.keyboard.press('Escape');
    await expect(editor(page).locator('sealpixel-stage svg [data-action="delete"]')).toHaveCount(0);
    await expect(region).toBeFocused();
    await expect(region).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Enter');
    await expect(editor(page).locator('sealpixel-stage svg [data-action="delete"]')).toHaveCount(1);
    await expect(region).toHaveAttribute('aria-pressed', 'true');
    await expect(history(page)).toHaveValue('8');

    // A focused, selected region is what the tool-panel scans never see.
    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    );
    expect(
      serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
    ).toEqual([]);

    // Delete removes the last region and hands focus to the editor.
    await page.keyboard.press('Delete');
    await expect(region).toHaveCount(0);
    await expect(history(page)).toHaveValue('9');
    await expect(editor(page)).toBeFocused();

    // Undo from the same focus still works: the keys did not swallow it.
    await page.keyboard.press('ControlOrMeta+z');
    await expect(region).toHaveCount(1);
    await expect(history(page)).toHaveValue('8');
  });

  test('Tab moves between regions and selects the one it lands on', async ({ page }) => {
    await loadFixture(page);
    const draw = await openTool(page, 'redact');
    await draw(0.1, 0.1, 0.3, 0.3);
    await draw(0.6, 0.6, 0.8, 0.8);
    await expect(history(page)).toHaveValue('2');
    const regions = editor(page).locator('sealpixel-stage svg [data-region]');
    await expect(regions).toHaveCount(2);
    await expect(regions.nth(1)).toBeFocused();

    await page.keyboard.press('Shift+Tab');
    await expect(regions.nth(0)).toBeFocused();
    await expect(regions.nth(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(regions.nth(1)).toHaveAttribute('aria-pressed', 'false');
    await expect(regions.nth(0)).toHaveAttribute('aria-label', 'Region 1');
    const ring = await regions.nth(0).evaluate(strokeAndFocus);
    expect(ring.stroke).toBe(ring.focus);

    await page.keyboard.press('Tab');
    await expect(regions.nth(1)).toBeFocused();
    await expect(regions.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(history(page)).toHaveValue('2');

    // Deleting the second hands focus and the selection to the first.
    await page.keyboard.press('Backspace');
    await expect(regions).toHaveCount(1);
    await expect(regions.nth(0)).toBeFocused();
    await expect(regions.nth(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(history(page)).toHaveValue('3');
  });

  test('Escape while drawing drops the shape', async ({ page }) => {
    await loadFixture(page);
    const draw = await openTool(page, 'redact');
    const canvas = editor(page).locator('sealpixel-stage svg [data-canvas]');
    const box = (await canvas.boundingBox()) as Box;
    const regions = editor(page).locator('sealpixel-stage svg [data-region]');
    const cancelled = async (x0: number, y0: number) => {
      await page.mouse.move(box.x + box.width * x0, box.y + box.height * y0);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * (x0 + 0.2), box.y + box.height * (y0 + 0.2), {
        steps: 4,
      });
      await page.keyboard.press('Escape');
      await page.mouse.up();
    };
    await cancelled(0.2, 0.2);
    await expect(regions).toHaveCount(0);
    await expect(history(page)).toHaveValue('0');

    // With a region focused and selected, Escape still goes to the drawing,
    // and the region keeps its selection.
    await draw(0.1, 0.1, 0.3, 0.3);
    await expect(regions.nth(0)).toBeFocused();
    await cancelled(0.6, 0.6);
    await expect(regions).toHaveCount(1);
    await expect(history(page)).toHaveValue('1');
    await expect(regions.nth(0)).toHaveAttribute('aria-pressed', 'true');
  });

  test('a focused element that leaves through undo or the trash hands focus to the editor', async ({
    page,
  }) => {
    await loadFixture(page);
    const draw = await openTool(page, 'redact');
    const region = editor(page).locator('sealpixel-stage svg [data-region]');
    await draw(0.2, 0.2, 0.5, 0.5);
    await expect(region).toBeFocused();

    // Undo removes the focused region; redo must still reach the editor.
    await page.keyboard.press('ControlOrMeta+z');
    await expect(region).toHaveCount(0);
    await expect(editor(page)).toBeFocused();
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect(region).toHaveCount(1);
    await expect(history(page)).toHaveValue('1');

    // Redo brings the region back without focus; a pointer press gives it
    // focus, and a pointer press on the trash then removes the focused region.
    await region.click();
    await expect(region).toBeFocused();
    await editor(page).locator('sealpixel-stage svg [data-action="delete"]').click();
    await expect(region).toHaveCount(0);
    await expect(editor(page)).toBeFocused();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(region).toHaveCount(1);
  });

  test('an annotation moves and deletes from the keyboard', async ({ page }) => {
    await loadFixture(page);
    const draw = await openTool(page, 'annotate');
    await draw(0.1, 0.1, 0.4, 0.4);
    await expect(history(page)).toHaveValue('1');
    const shape = editor(page).locator('sealpixel-stage svg [data-shape]');
    await expect(shape).toBeFocused();
    await expect(shape).toHaveAttribute('aria-label', 'Rectangle 1');
    const start = (await shape.boundingBox()) as Box;
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
    await expect(history(page)).toHaveValue('4');
    const moved = (await shape.boundingBox()) as Box;
    expect(Math.abs(moved.x - start.x - 3)).toBeLessThanOrEqual(1);
    await page.keyboard.press('Backspace');
    await expect(shape).toHaveCount(0);
    await expect(history(page)).toHaveValue('5');
    await expect(editor(page)).toBeFocused();
  });

  test('an uploaded sticker takes focus, moves and deletes from the keyboard', async ({ page }) => {
    await loadFixture(page);
    await editor(page).locator('sealpixel-toolbar [data-tool="sticker"]').click();
    await editor(page)
      .locator('[data-field="upload"]')
      .setInputFiles({
        name: 'logo.png',
        mimeType: 'image/png',
        buffer: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
          'base64',
        ),
      });
    await expect(history(page)).toHaveValue('1');
    const item = editor(page).locator('sealpixel-stage svg [data-item]');
    await expect(item).toBeFocused();
    await expect(item).toHaveAttribute('aria-label', 'Sticker 1');
    const start = (await item.boundingBox()) as Box;
    await page.keyboard.press('ArrowLeft');
    await expect(history(page)).toHaveValue('2');
    const moved = (await item.boundingBox()) as Box;
    expect(Math.abs(start.x - moved.x - 1)).toBeLessThanOrEqual(1);
    await page.keyboard.press('Delete');
    await expect(item).toHaveCount(0);
    await expect(history(page)).toHaveValue('3');
    await expect(editor(page)).toBeFocused();
  });

  /** A slice of the session document: the document is read in the page, `pick` runs here. */
  const docOf = async <T>(page: Page, pick: (doc: Record<string, unknown>) => T): Promise<T> =>
    pick(
      await editor(page).evaluate((el) =>
        (el as unknown as { getSession: () => { getDocument: () => Record<string, unknown> } })
          .getSession()
          .getDocument(),
      ),
    );
  type Region = {
    kind: string;
    rect?: { x: number; y: number; width: number; height: number };
    rotation?: number;
    points?: [number, number][];
  };
  const firstRegion = (page: Page) =>
    docOf(page, (doc) => (doc.redact as { regions: { region: Region }[] }).regions[0]?.region);
  /** Switches the tool from the keyboard and focuses the image of its overlay. */
  const openByKeyboard = async (page: Page, tool: string) => {
    await editor(page).locator(`sealpixel-toolbar [data-tool="${tool}"]`).focus();
    await page.keyboard.press('Enter');
  };
  const live = (page: Page) => editor(page).locator('#live');

  test('a redaction is added, resized and turned with the keyboard alone', async ({ page }) => {
    await loadFixture(page);
    await openByKeyboard(page, 'redact');
    const canvas = editor(page).locator('sealpixel-stage svg [data-canvas]');
    await expect(canvas).toHaveAttribute('aria-label', 'Add a region');
    await canvas.focus();
    await page.keyboard.press('Enter');
    await expect(history(page)).toHaveValue('1');
    const region = editor(page).locator('sealpixel-stage svg [data-region]');
    await expect(region).toBeFocused();
    const added = (await firstRegion(page)) as Region;
    expect(added.kind).toBe('rect');
    const r0 = added.rect as NonNullable<Region['rect']>;
    // In the middle of the image, a quarter of its shorter side (80 px of 120 by 80).
    expect(r0.x + r0.width / 2).toBeCloseTo(0.5, 2);
    expect(r0.y + r0.height / 2).toBeCloseTo(0.5, 2);
    expect(r0.height * 80).toBeCloseTo(20, 0);

    // Tab reaches the handles in order: nw, n, ne, e, se.
    for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
    const se = editor(page).locator('sealpixel-stage svg [data-handle="se"]');
    await expect(se).toBeFocused();
    await expect(se).toHaveAttribute('aria-label', 'Resize from the bottom-right corner');
    // One tap is one update.
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
    await expect(history(page)).toHaveValue('4');
    await page.keyboard.press('Shift+ArrowDown');
    await expect(history(page)).toHaveValue('5');
    const grown = (await firstRegion(page)) as Region;
    const r1 = grown.rect as NonNullable<Region['rect']>;
    expect(grown.kind).toBe('rect');
    expect(r1.x).toBeCloseTo(r0.x, 6);
    expect(r1.y).toBeCloseTo(r0.y, 6);
    expect(r1.width).toBeGreaterThan(r0.width);
    expect(r1.height).toBeGreaterThan(r0.height);
    await expect(live(page)).toHaveText(/\d+ by \d+ pixels/);
    await expect(se).toBeFocused();

    // s, sw, w, then the turn knob: an ARIA slider.
    for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
    const knob = editor(page).locator('sealpixel-stage svg [data-handle="rotate"]');
    await expect(knob).toBeFocused();
    await expect(knob).toHaveAttribute('role', 'slider');
    await expect(knob).toHaveAttribute('aria-valuenow', '0');
    await expect(knob).toHaveAttribute('aria-valuemin', '-180');
    await expect(knob).toHaveAttribute('aria-valuemax', '180');
    await page.keyboard.press('ArrowRight');
    await expect(knob).toHaveAttribute('aria-valuenow', '1');
    await expect(knob).toHaveAttribute('aria-valuetext', '1°');
    await expect(history(page)).toHaveValue('6');
    await page.keyboard.press('Shift+ArrowRight');
    await expect(knob).toHaveAttribute('aria-valuenow', '16');
    await page.keyboard.press('PageUp');
    await expect(knob).toHaveAttribute('aria-valuenow', '31');
    await page.keyboard.press('ArrowDown');
    await expect(knob).toHaveAttribute('aria-valuenow', '30');
    await expect(history(page)).toHaveValue('9');
    const turned = (await firstRegion(page)) as Region;
    expect(turned.kind).toBe('rect');
    expect(((turned.rotation ?? 0) * 180) / Math.PI).toBeCloseTo(30, 6);
    // A turn keeps the size.
    expect(turned.rect?.width).toBeCloseTo(r1.width, 6);

    // A held key changes the preview only; the release writes one update.
    await page.keyboard.down('ArrowRight');
    await expect
      .poll(async () => Number(await knob.getAttribute('aria-valuenow')))
      .toBeGreaterThan(30);
    await expect(history(page)).toHaveValue('9');
    await page.keyboard.up('ArrowRight');
    await expect(history(page)).toHaveValue('10');

    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    );
    expect(
      serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
    ).toEqual([]);
  });

  test('the annotate turn slider goes to its ends with Home and End', async ({ page }) => {
    await loadFixture(page);
    await openByKeyboard(page, 'annotate');
    const canvas = editor(page).locator('sealpixel-stage svg [data-canvas]');
    await canvas.focus();
    await page.keyboard.press('Space');
    await expect(history(page)).toHaveValue('1');
    const shape = editor(page).locator('sealpixel-stage svg [data-shape]');
    await expect(shape).toBeFocused();
    await expect(shape).toHaveAttribute('aria-label', 'Rectangle 1');
    const knob = editor(page).locator('sealpixel-stage svg [data-handle="rotate"]');
    await knob.focus();
    await page.keyboard.press('End');
    await expect(knob).toHaveAttribute('aria-valuenow', '180');
    await page.keyboard.press('ArrowRight');
    await expect(knob).toHaveAttribute('aria-valuenow', '180');
    await page.keyboard.press('Home');
    await expect(knob).toHaveAttribute('aria-valuenow', '-180');
    await page.keyboard.press('PageDown');
    await expect(knob).toHaveAttribute('aria-valuenow', '-180');
    await page.keyboard.press('PageUp');
    await expect(knob).toHaveAttribute('aria-valuenow', '-165');
    const rotation = await docOf(
      page,
      (doc) => (doc.annotate as { shapes: { shape: { rotation?: number } }[] }).shapes[0]?.shape,
    );
    expect((((rotation as { rotation?: number }).rotation ?? 0) * 180) / Math.PI).toBeCloseTo(
      -165,
      6,
    );

    // A line gets its two end points as handles.
    await editor(page).locator('[data-kind="line"] button').focus();
    await page.keyboard.press('Enter');
    await canvas.focus();
    await page.keyboard.press('Enter');
    await expect(history(page)).toHaveValue('5');
    const to = editor(page).locator('sealpixel-stage svg [data-handle="to"]');
    await to.focus();
    await expect(to).toHaveAttribute('aria-label', 'End point');
    await page.keyboard.press('Shift+ArrowRight');
    await expect(history(page)).toHaveValue('6');
  });

  test('the turn slider keeps its value through a quarter turn of a redact rect', async ({
    page,
  }) => {
    await loadFixture(page);
    await openByKeyboard(page, 'redact');
    await editor(page).locator('sealpixel-stage svg [data-canvas]').focus();
    await page.keyboard.press('Enter');
    const knob = editor(page).locator('sealpixel-stage svg [data-handle="rotate"]');
    await knob.focus();
    // At 90° the log stores the rect unturned with its sides swapped; the
    // slider still reads 90 and goes on from there.
    for (const value of [15, 30, 45, 60, 75, 90, 105, 120]) {
      await page.keyboard.press('PageUp');
      await expect(knob).toHaveAttribute('aria-valuenow', String(value));
    }
    await expect(history(page)).toHaveValue('9');
    const turned = (await firstRegion(page)) as Region;
    // The rect stored unturned at 90° turned on by 30°.
    expect(((turned.rotation ?? 0) * 180) / Math.PI).toBeCloseTo(30, 6);
  });

  for (const tool of ['redact', 'annotate'] as const) {
    test(`Home and End are absolute on a freeform ${tool} shape`, async ({ page }) => {
      await loadFixture(page);
      if (tool === 'redact') {
        await editor(page).evaluate((el) => {
          (el as unknown as { pluginOptions: unknown }).pluginOptions = {
            redact: { shapes: ['path'] },
          };
        });
      }
      await openByKeyboard(page, tool);
      if (tool === 'annotate') {
        await editor(page).locator('[data-kind="path"] button').focus();
        await page.keyboard.press('Enter');
      }
      await editor(page).locator('sealpixel-stage svg [data-canvas]').focus();
      await page.keyboard.press('Enter');
      await expect(history(page)).toHaveValue('1');
      const points = () =>
        docOf(page, (doc) =>
          tool === 'redact'
            ? (doc.redact as { regions: { region: { points: number[][] } }[] }).regions[0]?.region
                .points
            : (doc.annotate as { shapes: { shape: { points: number[][] } }[] }).shapes[0]?.shape
                .points,
        );
      const start = await points();
      const knob = editor(page).locator('sealpixel-stage svg [data-handle="rotate"]');
      await knob.focus();
      await expect(knob).toHaveAttribute('aria-valuenow', '0');
      await page.keyboard.press('ArrowRight');
      await expect(knob).toHaveAttribute('aria-valuenow', '1');
      await page.keyboard.press('ArrowRight');
      await expect(knob).toHaveAttribute('aria-valuenow', '2');
      await expect(history(page)).toHaveValue('3');
      // Home turns to -180°, from wherever the slider is; a second Home does nothing.
      await page.keyboard.press('Home');
      await expect(knob).toHaveAttribute('aria-valuenow', '-180');
      await expect(history(page)).toHaveValue('4');
      const home = await points();
      await page.keyboard.press('Home');
      await expect(knob).toHaveAttribute('aria-valuenow', '-180');
      await expect(history(page)).toHaveValue('4');
      expect(await points()).toEqual(home);
      expect(home).not.toEqual(start);
      await page.keyboard.press('End');
      await expect(knob).toHaveAttribute('aria-valuenow', '180');
      const atEnd = await history(page).inputValue();
      const end = await points();
      await page.keyboard.press('End');
      await expect(knob).toHaveAttribute('aria-valuenow', '180');
      await expect(history(page)).toHaveValue(atEnd);
      expect(await points()).toEqual(end);
    });
  }

  test('the keyboard adds the shape the options allow, and transform: false hides the handles', async ({
    page,
  }) => {
    await loadFixture(page);
    await editor(page).evaluate((el) => {
      (el as unknown as { pluginOptions: unknown }).pluginOptions = {
        redact: { shapes: ['path'], enforce: true, transform: false },
      };
    });
    await openByKeyboard(page, 'redact');
    const canvas = editor(page).locator('sealpixel-stage svg [data-canvas]');
    await canvas.focus();
    await page.keyboard.press('Enter');
    await expect(history(page)).toHaveValue('1');
    const added = (await firstRegion(page)) as Region;
    expect(added.kind).toBe('path');
    await expect(editor(page).locator('sealpixel-stage svg [data-region]')).toBeFocused();
    await expect(editor(page).locator('sealpixel-stage svg [data-handle]')).toHaveCount(0);
  });

  test('the crop handles and the frame work from the keyboard', async ({ page }) => {
    await loadFixture(page);
    await openByKeyboard(page, 'crop');
    const rect = () =>
      docOf(page, (doc) => (doc.crop as { rect: { x: number; y: number; width: number } }).rect);
    const se = editor(page).locator('sealpixel-stage svg [data-handle="se"]');
    await se.focus();
    await expect(se).toHaveAttribute('aria-label', 'Resize from the bottom-right corner');
    const before = Number(await history(page).inputValue());
    await page.keyboard.press('Shift+ArrowLeft');
    await page.keyboard.press('Shift+ArrowUp');
    await expect(history(page)).toHaveValue(String(before + 2));
    const shrunk = await rect();
    expect(shrunk.x).toBe(0);
    expect(shrunk.width).toBeLessThan(1);
    await expect(live(page)).toHaveText(/\d+ by \d+ pixels/);

    const frame = editor(page).locator('sealpixel-stage svg [data-handle="move"]');
    await frame.focus();
    await expect(frame).toHaveAttribute('aria-label', 'Crop area');
    await page.keyboard.press('Shift+ArrowRight');
    await expect(history(page)).toHaveValue(String(before + 3));
    const moved = await rect();
    expect(moved.x).toBeGreaterThan(0);
    expect(moved.width).toBeCloseTo(shrunk.width, 9);

    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    );
    expect(
      serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
    ).toEqual([]);
  });

  test('Enter on a handle writes the crop of a held arrow key before it leaves the tool', async ({
    page,
  }) => {
    await loadFixture(page);
    await openByKeyboard(page, 'crop');
    const se = editor(page).locator('sealpixel-stage svg [data-handle="se"]');
    await se.focus();
    await page.keyboard.down('ArrowLeft');
    await page.keyboard.down('ArrowLeft');
    await page.keyboard.down('ArrowLeft');
    await page.keyboard.press('Enter');
    await page.keyboard.up('ArrowLeft');
    await expect
      .poll(() =>
        editor(page).evaluate((el) => (el as unknown as { activeTool: string }).activeTool),
      )
      .not.toBe('crop');
    const width = await docOf(page, (doc) => (doc.crop as { rect: { width: number } }).rect.width);
    expect(width).toBeLessThan(1);
  });

  test('a right-click on the crop frame starts no drag', async ({ page }) => {
    await loadFixture(page);
    await openByKeyboard(page, 'crop');
    const frame = editor(page).locator('sealpixel-stage svg [data-handle="move"]');
    const box = (await frame.boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    // Asserted with the button down: the release can stay away behind a menu.
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down({ button: 'right' });
    await expect(editor(page).locator('sealpixel-stage svg [data-crop-handles]')).toBeVisible();
    await expect(editor(page).locator('sealpixel-stage svg [data-crop-grid]')).toHaveCount(0);
    await page.mouse.up({ button: 'right' });
  });
});
