import { expect, type Page, test } from '@playwright/test';

const editor = (page: Page) => page.locator('#editor');

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface EditorHandle {
  pluginOptions: unknown;
  getSession: () => {
    dispatch: (op: unknown) => void;
    whenIdle: () => Promise<void>;
    getDocument: () => { crop: { rect: Rect; aspect: number | null } };
  };
}

const history = (page: Page) => editor(page).locator('sealpixel-nav input[type="range"]');
const crop = (page: Page) =>
  editor(page).evaluate((el) => (el as unknown as EditorHandle).getSession().getDocument().crop);
const boxOf = async (page: Page, handle: string) =>
  (await editor(page)
    .locator(`sealpixel-stage svg [data-handle="${handle}"]`)
    .boundingBox()) as Rect;

/**
 * Loads the 120 by 80 fixture, opens the crop tool and sets the crop.
 * Returns the box of the whole image on screen.
 */
async function open(page: Page, rect: Rect, options?: Record<string, unknown>) {
  await page.goto('/?restore=0');
  if (options) {
    await editor(page).evaluate((el, crop) => {
      (el as unknown as EditorHandle).pluginOptions = { crop };
    }, options);
  }
  await page.getByRole('button', { name: 'Load fixture' }).click();
  await expect(editor(page).locator('sealpixel-stage canvas')).toBeVisible();
  await editor(page).locator('sealpixel-toolbar [data-tool="crop"]').click();
  await expect(editor(page).locator('sealpixel-stage svg [data-handle="move"]')).toBeVisible();
  const image = (await editor(page).locator('sealpixel-stage canvas').boundingBox()) as Rect;
  await editor(page).evaluate(async (el, r) => {
    const session = (el as unknown as EditorHandle).getSession();
    session.dispatch({ type: 'crop.set', id: 'start', rect: r });
    await session.whenIdle();
  }, rect);
  await expect.poll(async () => (await crop(page)).rect.width).toBeCloseTo(rect.width, 9);
  return image;
}

/** Presses on the middle of a handle and moves by a share of the image. The button stays down. */
async function pull(page: Page, handle: string, image: Rect, dx: number, dy: number) {
  const box = await boxOf(page, handle);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx * image.width, y + dy * image.height, { steps: 6 });
}

const start = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };

test.describe('crop drag', () => {
  test('Escape cancels a drag, and nothing reaches the edit log', async ({ page }) => {
    const image = await open(page, start);
    const before = await history(page).inputValue();
    await pull(page, 'se', image, -0.2, -0.2);
    await expect(editor(page).locator('sealpixel-stage svg [data-crop-grid]')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(editor(page).locator('sealpixel-stage svg [data-crop-grid]')).toHaveCount(0);
    await page.mouse.up();
    expect((await crop(page)).rect).toEqual(start);
    await expect(history(page)).toHaveValue(before);
    const frame = await boxOf(page, 'move');
    // The box of the frame includes its stroke.
    expect(Math.abs(frame.width - image.width / 2)).toBeLessThan(3);
  });

  test('Shift holds the ratio of a frame with no ratio set', async ({ page }) => {
    const image = await open(page, start);
    await page.keyboard.down('Shift');
    await pull(page, 'se', image, -0.2, -0.05);
    await page.mouse.up();
    await page.keyboard.up('Shift');
    const { rect, aspect } = await crop(page);
    expect(aspect).toBeNull();
    expect(rect.width).toBeLessThan(0.5);
    expect(rect.width / rect.height).toBeCloseTo(1, 2);
    expect(rect.x).toBeCloseTo(0.25, 9);
    expect(rect.y).toBeCloseTo(0.25, 9);
  });

  test('Shift acts when it is pressed during the drag, without a pointer move', async ({
    page,
  }) => {
    const image = await open(page, start);
    await pull(page, 'se', image, -0.2, -0.05);
    const free = await boxOf(page, 'move');
    expect(free.width / free.height).not.toBeCloseTo(image.width / image.height, 1);
    await page.keyboard.down('Shift');
    await expect
      .poll(async () => {
        const held = await boxOf(page, 'move');
        return held.width / held.height;
      })
      .toBeCloseTo(image.width / image.height, 1);
    await page.mouse.up();
    await page.keyboard.up('Shift');
  });

  test('Alt resizes about the centre of the frame', async ({ page }) => {
    const image = await open(page, start);
    await page.keyboard.down('Alt');
    await pull(page, 'e', image, -0.1, 0);
    await page.mouse.up();
    await page.keyboard.up('Alt');
    const { rect } = await crop(page);
    expect(rect.width).toBeCloseTo(0.3, 1);
    expect(rect.x + rect.width / 2).toBeCloseTo(0.5, 6);
    expect(rect.height).toBeCloseTo(0.5, 9);
  });

  test('a corner pulled past the opposite corner turns the frame over', async ({ page }) => {
    const image = await open(page, start);
    await pull(page, 'se', image, -0.6, -0.6);
    await page.mouse.up();
    const { rect } = await crop(page);
    // The fixed corner is now the bottom-right corner of the frame.
    expect(rect.x + rect.width).toBeCloseTo(0.25, 6);
    expect(rect.y + rect.height).toBeCloseTo(0.25, 6);
    expect(rect.width).toBeGreaterThan(0.05);
  });

  test('an edge with a ratio set grows the frame equally on both sides', async ({ page }) => {
    // A landscape frame: the menu keeps the orientation that the frame has.
    const image = await open(page, { x: 0.25, y: 0.25, width: 0.5, height: 0.25 });
    await editor(page).locator('[data-field="aspect"]').selectOption({ label: '3:2' });
    const before = (await crop(page)).rect;
    await pull(page, 'e', image, 0.1, 0);
    await page.mouse.up();
    const { rect, aspect } = await crop(page);
    expect(aspect).toBeCloseTo(1.5, 9);
    expect(rect.width).toBeGreaterThan(before.width + 0.05);
    expect(rect.x).toBeCloseTo(before.x, 9);
    expect(rect.y + rect.height / 2).toBeCloseTo(before.y + before.height / 2, 6);
    // 120 by 80: a 3:2 frame has equal normalised sides.
    expect(rect.width / rect.height).toBeCloseTo(1, 6);
  });

  test('a corner turns a ratio to portrait when the menu has both orientations', async ({
    page,
  }) => {
    const image = await open(page, start, {
      aspects: [
        { label: '3:2', value: 3 / 2 },
        { label: '2:3', value: 2 / 3 },
      ],
      defaultAspect: 3 / 2,
      enforce: true,
    });
    expect((await crop(page)).aspect).toBeCloseTo(1.5, 9);
    // From 60 by 40 pixels to a pull of 24 by 44 pixels from the fixed corner.
    await pull(page, 'se', image, -0.3, 0.05);
    await page.mouse.up();
    const { rect, aspect } = await crop(page);
    expect(aspect).toBeCloseTo(2 / 3, 9);
    expect((rect.width * 120) / (rect.height * 80)).toBeCloseTo(2 / 3, 6);
    await expect(editor(page).locator('[data-field="aspect"] option:checked')).toHaveText('2:3');
  });

  test('a corner keeps the orientation when the menu has one orientation only', async ({
    page,
  }) => {
    const image = await open(page, start, {
      aspects: [{ label: '3:2', value: 3 / 2 }],
      defaultAspect: 3 / 2,
      enforce: true,
    });
    await pull(page, 'se', image, -0.3, 0.05);
    await page.mouse.up();
    const { rect, aspect } = await crop(page);
    expect(aspect).toBeCloseTo(1.5, 9);
    expect((rect.width * 120) / (rect.height * 80)).toBeCloseTo(1.5, 6);
  });

  test('a corner turns a ratio to portrait when the menu has a free entry', async ({ page }) => {
    // The default list has each ratio once, and a free entry.
    const image = await open(page, start);
    await editor(page).locator('[data-field="aspect"]').selectOption({ label: '3:2' });
    await pull(page, 'se', image, -0.3, 0.05);
    await page.mouse.up();
    const { rect, aspect } = await crop(page);
    expect(aspect).toBeCloseTo(2 / 3, 9);
    expect((rect.width * 120) / (rect.height * 80)).toBeCloseTo(2 / 3, 6);
    // The menu shows the entry of the ratio.
    await expect(editor(page).locator('[data-field="aspect"] option:checked')).toHaveText('3:2');
  });

  test('a held arrow key stops at the smallest frame and does not move it', async ({ page }) => {
    await open(page, { x: 0.25, y: 0.25, width: 0.1, height: 0.5 });
    const se = editor(page).locator('sealpixel-stage svg [data-handle="se"]');
    await se.focus();
    await page.keyboard.down('Shift');
    for (let i = 0; i < 12; i++) await page.keyboard.down('ArrowLeft');
    await page.keyboard.up('ArrowLeft');
    await page.keyboard.up('Shift');
    const { rect } = await crop(page);
    expect(rect.x).toBeCloseTo(0.25, 9);
    expect(rect.width).toBeLessThan(0.01);
    expect(rect.width).toBeGreaterThan(0);
    // The labels do not go below the one pixel that the render gives.
    await expect(
      editor(page).locator('sealpixel-stage svg [data-crop-label="width"] text'),
    ).toHaveText('1 px');
  });

  test('a small frame can still be moved from its middle', async ({ page }) => {
    const image = await open(page, { x: 0.5, y: 0.5, width: 0.025, height: 0.0375 });
    const frame = await boxOf(page, 'move');
    expect(frame.width).toBeLessThan(16);
    const x = frame.x + frame.width / 2;
    const y = frame.y + frame.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - image.width * 0.2, y - image.height * 0.2, { steps: 5 });
    await page.mouse.up();
    const { rect } = await crop(page);
    expect(rect.x).toBeCloseTo(0.3, 2);
    expect(rect.y).toBeCloseTo(0.3, 2);
    expect(rect.width).toBeCloseTo(0.025, 9);
    expect(rect.height).toBeCloseTo(0.0375, 9);
  });

  test('a press and release with no move writes nothing, also with a ratio set', async ({
    page,
  }) => {
    await open(page, { x: 0.13, y: 0.17, width: 0.31, height: 0.37 });
    await editor(page).locator('[data-field="aspect"]').selectOption({ label: '16:9' });
    const before = await history(page).inputValue();
    for (const handle of ['nw', 'e', 's', 'se']) {
      const box = await boxOf(page, handle);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.up();
    }
    await expect(history(page)).toHaveValue(before);
  });
});
