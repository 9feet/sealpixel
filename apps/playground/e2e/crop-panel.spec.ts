import { expect, type Page, test } from '@playwright/test';

const editor = (page: Page) => page.locator('#editor');

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Crop {
  rect: Rect;
  aspect: number | null;
  rotation: number;
  flipX: boolean;
}

interface EditorHandle {
  pluginOptions: unknown;
  getSession: () => {
    dispatch: (op: unknown) => void;
    whenIdle: () => Promise<void>;
    getDocument: () => { crop: Crop };
  };
}

const history = (page: Page) => editor(page).locator('sealpixel-nav input[type="range"]');
const crop = (page: Page) =>
  editor(page).evaluate((el) => (el as unknown as EditorHandle).getSession().getDocument().crop);
const menu = (page: Page) => editor(page).locator('[data-field="aspect"]');
const field = (page: Page, name: string) => editor(page).locator(`[data-field="${name}"]`);
/** The size of a rect of the 120 by 80 fixture in pixels, with no rotation. */
const pixels = (r: Rect) => ({ width: r.width * 120, height: r.height * 80 });
const centre = (r: Rect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

/** Loads the 120 by 80 fixture, opens the crop tool and sets the crop. */
async function open(page: Page, rect: Rect | null, options?: Record<string, unknown>) {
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
  if (rect) {
    await editor(page).evaluate(async (el, r) => {
      const session = (el as unknown as EditorHandle).getSession();
      session.dispatch({ type: 'crop.set', id: 'start', rect: r });
      await session.whenIdle();
    }, rect);
    await expect.poll(async () => (await crop(page)).rect.width).toBeCloseTo(rect.width, 9);
  }
}

/** Types a value into a number field and commits it with Tab. */
async function type(page: Page, name: string, value: string) {
  await field(page, name).fill(value);
  await field(page, name).press('Tab');
}

/** 60 by 40 pixels in the middle. */
const wide = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
/** 30 by 60 pixels. */
const tall = { x: 0.25, y: 0.125, width: 0.25, height: 0.75 };

test.describe('crop ratios', () => {
  test('the default menu has each ratio once, with a custom entry at the end', async ({ page }) => {
    await open(page, null);
    await expect(menu(page).locator('option')).toHaveText([
      'Free',
      'Original',
      'Square',
      '3:2',
      '4:3',
      '5:4',
      '7:5',
      '16:9',
      '2:1',
      '3:1',
      'Custom',
    ]);
  });

  test('a ratio from the menu keeps the centre and the area of the frame', async ({ page }) => {
    await open(page, wide);
    const before = Number(await history(page).inputValue());
    await menu(page).selectOption({ label: 'Square' });
    const { rect, aspect } = await crop(page);
    expect(aspect).toBe(1);
    const px = pixels(rect);
    expect(px.width).toBeCloseTo(px.height, 6);
    expect(px.width * px.height).toBeCloseTo(60 * 40, 6);
    expect(centre(rect).x).toBeCloseTo(0.5, 9);
    expect(centre(rect).y).toBeCloseTo(0.5, 9);
    await expect(history(page)).toHaveValue(String(before + 1));
  });

  test('a ratio from the menu keeps the orientation of the frame', async ({ page }) => {
    await open(page, tall);
    await menu(page).selectOption({ label: '3:2' });
    const { rect, aspect } = await crop(page);
    expect(aspect).toBeCloseTo(2 / 3, 9);
    const px = pixels(rect);
    expect(px.width / px.height).toBeCloseTo(2 / 3, 6);
    // The menu shows the entry of the ratio in both orientations.
    await expect(menu(page).locator('option:checked')).toHaveText('3:2');
  });

  test('a menu with no free entry gives each ratio as it is, with no custom entry and no switch', async ({
    page,
  }) => {
    const aspects = [
      { label: '3:2', value: 3 / 2 },
      { label: 'Square', value: 1 },
    ];
    await open(page, tall, { aspects, defaultAspect: 1, enforce: true });
    await expect(menu(page).locator('option')).toHaveText(['3:2', 'Square']);
    await menu(page).selectOption({ label: '3:2' });
    const { rect, aspect } = await crop(page);
    expect(aspect).toBeCloseTo(3 / 2, 9);
    const px = pixels(rect);
    expect(px.width / px.height).toBeCloseTo(3 / 2, 6);
    await expect(editor(page).locator('[data-action="orientation"]')).toHaveCount(0);
    // The key for the switch does nothing either.
    await editor(page).locator('sealpixel-stage svg [data-handle="move"]').focus();
    await page.keyboard.press('Shift+KeyX');
    expect((await crop(page)).aspect).toBeCloseTo(3 / 2, 9);
  });

  test('the orientation button and Shift+X turn the frame about its centre', async ({ page }) => {
    await open(page, tall);
    await menu(page).selectOption({ label: '4:3' });
    const before = await crop(page);
    expect(before.aspect).toBeCloseTo(3 / 4, 9);
    await editor(page).locator('[data-action="orientation"]').click();
    const turned = await crop(page);
    expect(turned.aspect).toBeCloseTo(4 / 3, 9);
    expect(pixels(turned.rect).width).toBeCloseTo(pixels(before.rect).height, 6);
    expect(pixels(turned.rect).height).toBeCloseTo(pixels(before.rect).width, 6);
    expect(centre(turned.rect).x).toBeCloseTo(centre(before.rect).x, 9);
    expect(centre(turned.rect).y).toBeCloseTo(centre(before.rect).y, 9);

    await editor(page).locator('sealpixel-stage svg [data-handle="move"]').focus();
    await page.keyboard.press('Shift+KeyX');
    const back = await crop(page);
    expect(back.aspect).toBeCloseTo(3 / 4, 9);
    expect(pixels(back.rect).width).toBeCloseTo(pixels(before.rect).width, 6);
  });

  test('the orientation switch turns a free frame too', async ({ page }) => {
    await open(page, tall);
    await editor(page).locator('[data-action="orientation"]').click();
    const { rect, aspect } = await crop(page);
    expect(aspect).toBeNull();
    expect(pixels(rect).width).toBeCloseTo(60, 6);
    expect(pixels(rect).height).toBeCloseTo(30, 6);
  });

  test('a quarter turn turns the ratio with the frame', async ({ page }) => {
    await open(page, wide);
    await menu(page).selectOption({ label: '3:1' });
    expect((await crop(page)).aspect).toBeCloseTo(3, 9);
    await editor(page).locator('[data-action="rotate-right"]').click();
    await expect.poll(async () => (await crop(page)).aspect).toBeCloseTo(1 / 3, 9);
    await expect(menu(page).locator('option:checked')).toHaveText('3:1');
  });

  test('the custom entry takes the ratio of the frame, and the two fields change it', async ({
    page,
  }) => {
    await open(page, wide, { enforce: true });
    await expect(editor(page).locator('[data-crop-custom]')).toHaveCount(0);
    await menu(page).selectOption('custom');
    await expect(field(page, 'ratio-width')).toHaveValue('60');
    await expect(field(page, 'ratio-height')).toHaveValue('40');
    expect((await crop(page)).aspect).toBeCloseTo(1.5, 9);

    await type(page, 'ratio-width', '5');
    await type(page, 'ratio-height', '4');
    const { rect, aspect } = await crop(page);
    // With `enforce`, the free entry of the menu permits every ratio.
    expect(aspect).toBeCloseTo(1.25, 9);
    const px = pixels(rect);
    expect(px.width / px.height).toBeCloseTo(1.25, 6);
    await expect(menu(page).locator('option:checked')).toHaveText('Custom');

    // Another entry closes the two fields.
    await menu(page).selectOption({ label: 'Free' });
    await expect(editor(page).locator('[data-crop-custom]')).toHaveCount(0);
    expect((await crop(page)).aspect).toBeNull();
  });

  test('a ratio that no entry has shows as the custom ratio', async ({ page }) => {
    await open(page, wide);
    await editor(page).evaluate(async (el) => {
      const session = (el as unknown as EditorHandle).getSession();
      session.dispatch({ type: 'crop.set', id: 'odd', aspect: 1.2345 });
      await session.whenIdle();
    });
    await expect(menu(page).locator('option:checked')).toHaveText('Custom');
    await expect(field(page, 'ratio-width')).toHaveValue('1.2345');
    await expect(field(page, 'ratio-height')).toHaveValue('1');
  });
});

test.describe('crop ratios as they are written', () => {
  test('a list with both orientations gives each entry as it is', async ({ page }) => {
    const aspects = [
      { label: '3:2', value: 3 / 2 },
      { label: '2:3', value: 2 / 3 },
    ];
    await open(page, wide, { aspects, defaultAspect: 3 / 2, enforce: true });
    await menu(page).selectOption({ label: '2:3' });
    expect((await crop(page)).aspect).toBeCloseTo(2 / 3, 9);
    await expect(menu(page).locator('option:checked')).toHaveText('2:3');
  });

  test('"Original" is the ratio of the source, also on a portrait frame', async ({ page }) => {
    await open(page, tall);
    await menu(page).selectOption({ label: 'Original' });
    const { rect, aspect } = await crop(page);
    expect(aspect).toBeCloseTo(1.5, 9);
    expect(pixels(rect).width / pixels(rect).height).toBeCloseTo(1.5, 6);
    await expect(menu(page).locator('option:checked')).toHaveText('Original');
  });

  test('a square has no orientation switch', async ({ page }) => {
    await open(page, wide);
    await expect(editor(page).locator('[data-action="orientation"]')).toHaveCount(1);
    await menu(page).selectOption({ label: 'Square' });
    await expect(editor(page).locator('[data-action="orientation"]')).toHaveCount(0);
  });

  test('the custom fields give width to height of the frame after it turned', async ({ page }) => {
    await open(page, wide);
    await menu(page).selectOption('custom');
    await type(page, 'ratio-width', '5');
    await type(page, 'ratio-height', '4');
    await editor(page).locator('[data-action="orientation"]').click();
    expect((await crop(page)).aspect).toBeCloseTo(0.8, 9);
    await expect(field(page, 'ratio-width')).toHaveValue('4');
    await expect(field(page, 'ratio-height')).toHaveValue('5');
    await expect(menu(page).locator('option:checked')).toHaveText('Custom');
  });

  test('a preset with the ratio of the custom entry closes the custom fields', async ({ page }) => {
    await open(page, wide);
    const before = Number(await history(page).inputValue());
    await menu(page).selectOption('custom');
    await expect(editor(page).locator('[data-crop-custom]')).toHaveCount(1);
    // The frame is 60 by 40, so 3:2 changes nothing in the edit log.
    await menu(page).selectOption({ label: '3:2' });
    await expect(editor(page).locator('[data-crop-custom]')).toHaveCount(0);
    await expect(history(page)).toHaveValue(String(before + 1));
  });

  test('the menu shows the ratio of the crop after a reset, also an entry picked before', async ({
    page,
  }) => {
    await open(page, null, { defaultAspect: 16 / 9 });
    await expect(menu(page).locator('option:checked')).toHaveText('16:9');
    // The load gives the largest frame of the ratio: 120 by 67.5.
    await expect(field(page, 'crop-width')).toHaveValue('120');
    await expect(field(page, 'crop-height')).toHaveValue('68');
    await menu(page).selectOption({ label: 'Square' });
    await menu(page).selectOption({ label: '16:9' });
    await menu(page).selectOption({ label: 'Square' });
    await editor(page).locator('[data-action="reset"]').click();
    expect((await crop(page)).aspect).toBeCloseTo(16 / 9, 9);
    await expect(menu(page).locator('option:checked')).toHaveText('16:9');
    await expect(field(page, 'crop-height')).toHaveValue('68');
  });
});

test.describe('crop fields', () => {
  test('an empty field changes nothing', async ({ page }) => {
    await open(page, wide);
    const before = await history(page).inputValue();
    await type(page, 'crop-width', '');
    await type(page, 'angle', '');
    expect((await crop(page)).rect).toEqual(wide);
    await expect(history(page)).toHaveValue(before);
    await expect(field(page, 'crop-width')).toHaveValue('60');
    await expect(field(page, 'angle')).toHaveValue('0.00');
  });

  test('the angle field follows the slider before the release', async ({ page }) => {
    await open(page, wide);
    await editor(page)
      .locator('sealpixel-slider[data-param="rotation"] input')
      .evaluate((input) => {
        (input as HTMLInputElement).value = '10';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    await expect(field(page, 'angle')).toHaveValue('10.00');
    expect((await crop(page)).rotation).toBe(0);
  });

  test('a typed width changes the frame about its centre', async ({ page }) => {
    await open(page, wide);
    await expect(field(page, 'crop-width')).toHaveValue('60');
    await expect(field(page, 'crop-height')).toHaveValue('40');
    const before = Number(await history(page).inputValue());
    await type(page, 'crop-width', '30');
    const { rect } = await crop(page);
    expect(pixels(rect).width).toBeCloseTo(30, 6);
    expect(pixels(rect).height).toBeCloseTo(40, 6);
    expect(centre(rect).x).toBeCloseTo(0.5, 9);
    await expect(history(page)).toHaveValue(String(before + 1));
  });

  test('with a ratio set, the other side follows a typed size', async ({ page }) => {
    await open(page, wide);
    await menu(page).selectOption({ label: '3:2' });
    await type(page, 'crop-height', '20');
    const { rect } = await crop(page);
    expect(pixels(rect).width).toBeCloseTo(30, 6);
    expect(pixels(rect).height).toBeCloseTo(20, 6);
    await expect(field(page, 'crop-width')).toHaveValue('30');
  });

  test('a size larger than the image is cut to it, and zero gives the largest frame', async ({
    page,
  }) => {
    await open(page, wide);
    await type(page, 'crop-width', '500');
    expect((await crop(page)).rect.width).toBeCloseTo(1, 9);
    await expect(field(page, 'crop-width')).toHaveValue('120');

    await menu(page).selectOption({ label: 'Square' });
    await type(page, 'crop-width', '10');
    expect(pixels((await crop(page)).rect).width).toBeCloseTo(10, 6);
    await type(page, 'crop-height', '0');
    const { rect } = await crop(page);
    expect(pixels(rect).width).toBeCloseTo(80, 6);
    expect(pixels(rect).height).toBeCloseTo(80, 6);
  });

  test('a value that changes nothing writes nothing and goes back to the size', async ({
    page,
  }) => {
    await open(page, { x: 0, y: 0, width: 1, height: 1 });
    const before = await history(page).inputValue();
    await type(page, 'crop-width', '999');
    await expect(field(page, 'crop-width')).toHaveValue('120');
    await expect(history(page)).toHaveValue(before);
  });

  test('the fields follow a drag before anything is written', async ({ page }) => {
    await open(page, wide);
    const handle = (await editor(page)
      .locator('sealpixel-stage svg [data-handle="e"]')
      .boundingBox()) as Rect;
    const x = handle.x + handle.width / 2;
    const y = handle.y + handle.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 80, y, { steps: 5 });
    await expect(field(page, 'crop-width')).not.toHaveValue('60');
    expect((await crop(page)).rect.width).toBeCloseTo(0.5, 9);
    await page.mouse.up();
    const px = Math.round(pixels((await crop(page)).rect).width);
    await expect(field(page, 'crop-width')).toHaveValue(String(px));
  });

  test('a typed angle turns the image about the frame centre', async ({ page }) => {
    await open(page, wide);
    await expect(field(page, 'angle')).toHaveValue('0.00');
    await type(page, 'angle', '12.34');
    await expect
      .poll(async () => ((await crop(page)).rotation * 180) / Math.PI)
      .toBeCloseTo(12.34, 6);
    await expect(field(page, 'angle')).toHaveValue('12.34');
    // The frame is in the middle and fits, so it keeps its size.
    await expect(field(page, 'crop-width')).toHaveValue('60');
    // An angle past the end of the slider stops there.
    await type(page, 'angle', '80');
    await expect.poll(async () => ((await crop(page)).rotation * 180) / Math.PI).toBeCloseTo(45, 6);
  });

  test('with no rotation there is no angle field, and a round crop has no fields', async ({
    page,
  }) => {
    await open(page, wide, { rotation: false });
    await expect(field(page, 'crop-width')).toHaveCount(1);
    await expect(field(page, 'angle')).toHaveCount(0);
    await open(page, null, { shape: 'circle' });
    await expect(field(page, 'crop-width')).toHaveCount(0);
    await expect(menu(page)).toHaveCount(0);
    await expect(editor(page).locator('[data-action="orientation"]')).toHaveCount(0);
  });
});

test.describe('crop reset', () => {
  test('gives the whole image with no ratio by default', async ({ page }) => {
    await open(page, wide);
    await menu(page).selectOption({ label: 'Square' });
    await editor(page).locator('[data-action="flip-x"]').click();
    await editor(page).locator('[data-action="reset"]').click();
    const after = await crop(page);
    expect(after.rect).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    expect(after.aspect).toBeNull();
    expect(after.flipX).toBe(false);
  });

  test('gives the default ratio again: the ratio of the source', async ({ page }) => {
    await open(page, null, { defaultAspect: -1 });
    // The load gives the ratio of the 120 by 80 source.
    await expect.poll(async () => (await crop(page)).aspect).toBeCloseTo(1.5, 9);
    await expect(menu(page).locator('option:checked')).toHaveText('Original');
    await menu(page).selectOption({ label: 'Square' });
    await editor(page).locator('[data-action="flip-x"]').click();
    expect((await crop(page)).aspect).toBe(1);
    await editor(page).locator('[data-action="reset"]').click();
    const after = await crop(page);
    expect(after.rect).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    expect(after.aspect).toBeCloseTo(1.5, 9);
    expect(after.flipX).toBe(false);
    await expect(menu(page).locator('option:checked')).toHaveText('Original');
  });
});
