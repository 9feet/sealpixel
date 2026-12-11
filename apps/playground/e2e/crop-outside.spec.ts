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
}

interface EditorHandle {
  pluginOptions: unknown;
  getSession: () => {
    dispatch: (op: unknown) => void;
    whenIdle: () => Promise<void>;
    getDocument: () => { crop: Crop };
  };
}

/** The fixture in pixels. */
const SOURCE = { width: 120, height: 80 };

const history = (page: Page) => editor(page).locator('sealpixel-nav input[type="range"]');
const crop = (page: Page) =>
  editor(page).evaluate((el) => (el as unknown as EditorHandle).getSession().getDocument().crop);
const svg = (page: Page) => editor(page).locator('sealpixel-stage svg');
const boxOf = async (page: Page, selector: string) =>
  (await svg(page).locator(selector).boundingBox()) as Rect;
const centreOf = (r: Rect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
/** The number of pixels across the preview on the stage: it changes when a turn lands. */
const previewWidth = (page: Page) =>
  editor(page)
    .locator('sealpixel-stage canvas')
    .evaluate((c) => (c as HTMLCanvasElement).width);
/** Resolves once no transition runs on the stage canvas, such as the eased rotation hint. */
const canvasStill = (page: Page) =>
  editor(page)
    .locator('sealpixel-stage canvas')
    .evaluate((c) => Promise.all(c.getAnimations().map((a) => a.finished)).then(() => undefined));

/**
 * Loads the 120 by 80 fixture, opens the crop tool and sets the crop.
 * Returns the box of the whole image on screen.
 */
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
  await expect(svg(page).locator('[data-handle="move"]')).toBeVisible();
  const image = (await editor(page).locator('sealpixel-stage canvas').boundingBox()) as Rect;
  if (rect) {
    await editor(page).evaluate(async (el, r) => {
      const session = (el as unknown as EditorHandle).getSession();
      session.dispatch({ type: 'crop.set', id: 'start', rect: r });
      await session.whenIdle();
    }, rect);
    await expect.poll(async () => (await crop(page)).rect.width).toBeCloseTo(rect.width, 9);
  }
  return image;
}

/**
 * Makes the image half as large on the stage. The box of a turned image then
 * fits in the view with room on each side, so the view has no reason to glide
 * after the turn lands, on a stage of any size.
 */
async function zoomOut(page: Page) {
  const stage = editor(page).locator('sealpixel-stage');
  const box = (await stage.boundingBox()) as Rect;
  const zoom = () => stage.evaluate((s) => (s as unknown as { zoom: number }).zoom);
  const before = await zoom();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, 70);
  await page.keyboard.up('Control');
  await expect.poll(zoom).toBeLessThan(before * 0.6);
}

/** A point on the screen from a share of the image. */
const at = (image: Rect, u: number, v: number) => ({
  x: image.x + u * image.width,
  y: image.y + v * image.height,
});

/** Presses at one share of the image and moves to another. The button stays down. */
async function drag(page: Page, image: Rect, from: [number, number], to: [number, number]) {
  const a = at(image, ...from);
  const b = at(image, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
}

/** The source pixel under the centre of a crop, measured from the image centre. */
function sourceCentre(c: Crop) {
  const sin = Math.sin(c.rotation);
  const cos = Math.cos(c.rotation);
  const bw = SOURCE.width * Math.abs(cos) + SOURCE.height * Math.abs(sin);
  const bh = SOURCE.width * Math.abs(sin) + SOURCE.height * Math.abs(cos);
  const x = (c.rect.x + c.rect.width / 2 - 0.5) * bw;
  const y = (c.rect.y + c.rect.height / 2 - 0.5) * bh;
  return { x: x * cos + y * sin, y: -x * sin + y * cos };
}

const middle = { x: 0.3, y: 0.3, width: 0.4, height: 0.4 };
/** Off the image centre, so a turn about the frame is not a turn about the image. */
const aside = { x: 0.55, y: 0.25, width: 0.3, height: 0.3 };

test.describe('crop outside the frame', () => {
  test('a drag away from the corners draws a new frame, as one step', async ({ page }) => {
    const image = await open(page, middle);
    const before = Number(await history(page).inputValue());
    await drag(page, image, [0.02, 0.5], [0.22, 0.9]);
    // The grid of thirds shows and the handles go, as for a handle drag.
    await expect(svg(page).locator('[data-crop-grid]')).toHaveCount(1);
    await expect(svg(page).locator('[data-crop-handles]')).toHaveCount(0);
    await page.mouse.up();
    const { rect } = await crop(page);
    expect(rect.x).toBeCloseTo(0.02, 2);
    expect(rect.y).toBeCloseTo(0.5, 2);
    expect(rect.width).toBeCloseTo(0.2, 2);
    expect(rect.height).toBeCloseTo(0.4, 2);
    await expect(history(page)).toHaveValue(String(before + 1));
  });

  test('with no crop yet, a drag on the image draws the frame', async ({ page }) => {
    const image = await open(page, null);
    await expect(svg(page).locator('[data-handle="move"]')).toHaveCSS('cursor', 'crosshair');
    await drag(page, image, [0.6, 0.7], [0.2, 0.2]);
    await page.mouse.up();
    const { rect } = await crop(page);
    expect(rect.x).toBeCloseTo(0.2, 2);
    expect(rect.y).toBeCloseTo(0.2, 2);
    expect(rect.width).toBeCloseTo(0.4, 2);
    expect(rect.height).toBeCloseTo(0.5, 2);
    // A frame that is not the whole image is moved from its middle.
    await expect(svg(page).locator('[data-handle="move"]')).toHaveCSS('cursor', 'move');
  });

  test('Escape drops a new frame', async ({ page }) => {
    const image = await open(page, middle);
    const before = await history(page).inputValue();
    await drag(page, image, [0.02, 0.5], [0.22, 0.9]);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect((await crop(page)).rect).toEqual(middle);
    await expect(history(page)).toHaveValue(before);
  });

  test('a new frame takes the ratio in the direction of the drag when the menu has both', async ({
    page,
  }) => {
    const aspects = [
      { label: '3:2', value: 3 / 2 },
      { label: '2:3', value: 2 / 3 },
    ];
    const image = await open(page, null, { aspects, defaultAspect: 3 / 2, enforce: true });
    await expect.poll(async () => (await crop(page)).aspect).toBeCloseTo(3 / 2, 6);
    // The crop of this ratio is the whole image, so the press is on the frame.
    await drag(page, image, [0.1, 0.1], [0.2, 0.8]);
    await page.mouse.up();
    const tall = await crop(page);
    expect(tall.aspect).toBeCloseTo(2 / 3, 6);
    expect((tall.rect.width * 120) / (tall.rect.height * 80)).toBeCloseTo(2 / 3, 2);
  });

  test('a new frame keeps the ratio when the menu has one orientation only', async ({ page }) => {
    const aspects = [{ label: '3:2', value: 3 / 2 }];
    const image = await open(page, null, { aspects, defaultAspect: 3 / 2, enforce: true });
    await expect.poll(async () => (await crop(page)).aspect).toBeCloseTo(3 / 2, 6);
    await drag(page, image, [0.1, 0.1], [0.2, 0.8]);
    await page.mouse.up();
    const after = await crop(page);
    expect(after.aspect).toBeCloseTo(3 / 2, 6);
    expect((after.rect.width * 120) / (after.rect.height * 80)).toBeCloseTo(3 / 2, 2);
  });

  test('a click outside the frame gives the largest frame', async ({ page }) => {
    const image = await open(page, middle);
    const before = Number(await history(page).inputValue());
    const p = at(image, 0.05, 0.5);
    await page.mouse.click(p.x, p.y);
    await expect.poll(async () => (await crop(page)).rect.width).toBeCloseTo(1, 9);
    expect((await crop(page)).rect).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    await expect(history(page)).toHaveValue(String(before + 1));
  });

  test('a click outside gives the largest frame of the ratio, also near a corner', async ({
    page,
  }) => {
    await open(page, middle);
    await editor(page).evaluate(async (el) => {
      const session = (el as unknown as EditorHandle).getSession();
      session.dispatch({
        type: 'crop.set',
        id: 'square',
        aspect: 1,
        rect: { x: 0.4, y: 0.35, width: 0.2, height: 0.3 },
      });
      await session.whenIdle();
    });
    const corner = centreOf(await boxOf(page, '[data-handle="nw"]'));
    await page.mouse.click(corner.x - 30, corner.y - 30);
    await expect.poll(async () => (await crop(page)).rect.height).toBeCloseTo(1, 9);
    const { rect, aspect } = await crop(page);
    expect(aspect).toBe(1);
    expect(rect.width).toBeCloseTo(80 / 120, 9);
    expect(rect.x).toBeCloseTo(1 / 6, 9);
    expect(rect.y).toBeCloseTo(0, 9);
  });

  test('a click outside the image changes nothing', async ({ page }) => {
    const image = await open(page, middle);
    const before = await history(page).inputValue();
    await page.mouse.click(image.x - 8, image.y + image.height / 2);
    expect((await crop(page)).rect).toEqual(middle);
    await expect(history(page)).toHaveValue(before);
  });

  test('a drag near a corner turns the image about the frame centre', async ({ page }) => {
    await open(page, aside);
    await zoomOut(page);
    const start = await crop(page);
    const frame = await boxOf(page, '[data-handle="move"]');
    const centre = centreOf(frame);
    // From a point outside the south-east corner, a quarter of the way round
    // would be 90°; this arc is 10°.
    const radius = Math.hypot(frame.width, frame.height) / 2 + 30;
    const from = Math.atan2(frame.height, frame.width);
    const to = from + (10 * Math.PI) / 180;
    const before = Number(await history(page).inputValue());
    await page.mouse.move(centre.x + radius * Math.cos(from), centre.y + radius * Math.sin(from));
    await expect(svg(page).locator('[data-crop-outside]')).toHaveCSS('cursor', /url/);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) {
      const a = from + ((to - from) * i) / 8;
      await page.mouse.move(centre.x + radius * Math.cos(a), centre.y + radius * Math.sin(a));
    }
    // The grid for a turn shows, and not the grid of thirds.
    await expect(svg(page).locator('[data-crop-turn-grid]')).toHaveCount(1);
    await expect(svg(page).locator('[data-crop-grid]')).toHaveCount(0);
    await expect(svg(page).locator('[data-crop-handles]')).toHaveCount(0);
    // The slider follows the turn before anything is written.
    await expect(editor(page).locator('sealpixel-slider[data-param="rotation"] output')).toHaveText(
      /^(9|10|11)\.\d°$/,
    );
    expect((await crop(page)).rotation).toBe(0);
    await canvasStill(page);
    const held = centreOf(await boxOf(page, '[data-handle="move"]'));
    expect(await previewWidth(page)).toBe(120);
    await page.mouse.up();
    await expect(svg(page).locator('[data-crop-turn-grid]')).toHaveCount(0);

    const turned = await crop(page);
    // The pointer is on whole pixels, so the arc is not exactly 10°.
    expect(Math.abs((turned.rotation * 180) / Math.PI - 10)).toBeLessThan(1.5);
    // The source pixel under the frame centre is the same one, and the frame
    // has its size: it fits inside the turned image.
    expect(sourceCentre(turned).x).toBeCloseTo(sourceCentre(start).x, 6);
    expect(sourceCentre(turned).y).toBeCloseTo(sourceCentre(start).y, 6);
    await expect(history(page)).toHaveValue(String(before + 1));

    // The turned preview lands where the hint showed it: the frame does not
    // move on the screen.
    await expect.poll(() => previewWidth(page)).not.toBe(120);
    const landed = centreOf(await boxOf(page, '[data-handle="move"]'));
    expect(Math.abs(landed.x - centre.x)).toBeLessThan(1.5);
    expect(Math.abs(landed.y - centre.y)).toBeLessThan(1.5);
    expect(Math.abs(held.x - centre.x)).toBeLessThan(1.5);
    expect(Math.abs(held.y - centre.y)).toBeLessThan(1.5);
  });

  test('Escape drops a turn', async ({ page }) => {
    await open(page, aside);
    const before = await history(page).inputValue();
    const corner = centreOf(await boxOf(page, '[data-handle="se"]'));
    await page.mouse.move(corner.x + 30, corner.y + 30);
    await page.mouse.down();
    await page.mouse.move(corner.x - 10, corner.y + 60, { steps: 6 });
    await expect(svg(page).locator('[data-crop-turn-grid]')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(svg(page).locator('[data-crop-turn-grid]')).toHaveCount(0);
    await page.mouse.up();
    const after = await crop(page);
    expect(after.rotation).toBe(0);
    expect(after.rect).toEqual(aside);
    await expect(history(page)).toHaveValue(before);
    await canvasStill(page);
    await expect(editor(page).locator('sealpixel-stage canvas')).toHaveCSS('transform', 'none');
  });

  test('a drag with Cmd or Ctrl turns the image from a point on the frame', async ({ page }) => {
    await open(page, middle);
    const frame = await boxOf(page, '[data-handle="move"]');
    const c = centreOf(frame);
    // Cmd on an Apple system, where Ctrl with a press opens the context menu.
    await page.keyboard.down('ControlOrMeta');
    await page.mouse.move(c.x + 60, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + 60, c.y + 30, { steps: 6 });
    await page.mouse.up();
    await page.keyboard.up('ControlOrMeta');
    const after = await crop(page);
    expect((after.rotation * 180) / Math.PI).toBeCloseTo(26.57, 0);
  });

  test('with no rotation, a drag near a corner draws a frame', async ({ page }) => {
    await open(page, middle, { rotation: false });
    const corner = centreOf(await boxOf(page, '[data-handle="nw"]'));
    await page.mouse.move(corner.x - 60, corner.y - 60);
    await expect(svg(page).locator('[data-crop-outside]')).toHaveCSS('cursor', 'crosshair');
    await page.mouse.down();
    await page.mouse.move(corner.x - 20, corner.y - 20, { steps: 6 });
    await expect(svg(page).locator('[data-crop-grid]')).toHaveCount(1);
    await page.mouse.up();
    const after = await crop(page);
    expect(after.rotation).toBe(0);
    expect(after.rect.x).toBeLessThan(middle.x);
    expect(after.rect.width).toBeLessThan(middle.width);
  });

  test('a round crop takes no new frame', async ({ page }) => {
    const image = await open(page, null, { shape: 'circle' });
    const start = await crop(page);
    const before = await history(page).inputValue();
    await drag(page, image, [0.02, 0.5], [0.1, 0.9]);
    await page.mouse.up();
    expect((await crop(page)).rect).toEqual(start.rect);
    await expect(history(page)).toHaveValue(before);
  });

  test('the slider turns the image about the frame centre, and the frame stays on the screen', async ({
    page,
  }) => {
    await open(page, aside);
    await zoomOut(page);
    const start = await crop(page);
    const centre = centreOf(await boxOf(page, '[data-handle="move"]'));
    await editor(page)
      .locator('sealpixel-slider[data-param="rotation"] input')
      .evaluate((input) => {
        const el = input as HTMLInputElement;
        el.value = '10';
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
    await expect.poll(() => previewWidth(page)).not.toBe(120);
    const turned = await crop(page);
    expect((turned.rotation * 180) / Math.PI).toBeCloseTo(10, 6);
    expect(sourceCentre(turned).x).toBeCloseTo(sourceCentre(start).x, 6);
    expect(sourceCentre(turned).y).toBeCloseTo(sourceCentre(start).y, 6);
    const landed = centreOf(await boxOf(page, '[data-handle="move"]'));
    expect(Math.abs(landed.x - centre.x)).toBeLessThan(1.5);
    expect(Math.abs(landed.y - centre.y)).toBeLessThan(1.5);
  });

  test('a turn and a turn back give the whole image again', async ({ page }) => {
    await open(page, null);
    const rotateTo = (deg: number) =>
      editor(page)
        .locator('sealpixel-slider[data-param="rotation"] input')
        .evaluate((input, v) => {
          const el = input as HTMLInputElement;
          el.value = String(v);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }, deg);
    await rotateTo(20);
    await expect.poll(async () => (await crop(page)).rect.width).toBeLessThan(0.9);
    await rotateTo(8);
    await expect.poll(async () => ((await crop(page)).rotation * 180) / Math.PI).toBeCloseTo(8, 6);
    await rotateTo(0);
    await expect.poll(async () => (await crop(page)).rotation).toBeCloseTo(0, 9);
    const { rect } = await crop(page);
    expect(rect.x).toBeCloseTo(0, 9);
    expect(rect.y).toBeCloseTo(0, 9);
    expect(rect.width).toBeCloseTo(1, 9);
    expect(rect.height).toBeCloseTo(1, 9);
    await expect(editor(page).locator('sealpixel-nav [part="dimensions"]')).toHaveText(
      /Output 120 by 80/,
    );
  });

  test('a press that moves a few pixels is a click', async ({ page }) => {
    const image = await open(page, middle);
    const p = at(image, 0.05, 0.5);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + 3, p.y + 3);
    await expect(svg(page).locator('[data-crop-grid]')).toHaveCount(0);
    await page.mouse.up();
    // The largest frame, and not a frame of three pixels.
    await expect.poll(async () => (await crop(page)).rect.width).toBeCloseTo(1, 9);

    // Near a corner the same press turns nothing.
    await editor(page).evaluate(async (el, r) => {
      const session = (el as unknown as EditorHandle).getSession();
      session.dispatch({ type: 'crop.set', id: 'again', rect: r });
      await session.whenIdle();
    }, aside);
    const corner = centreOf(await boxOf(page, '[data-handle="se"]'));
    await page.mouse.move(corner.x + 30, corner.y + 30);
    await page.mouse.down();
    await page.mouse.move(corner.x + 33, corner.y + 27);
    await page.mouse.up();
    await expect.poll(async () => (await crop(page)).rect.width).toBeCloseTo(1, 9);
    expect((await crop(page)).rotation).toBe(0);
  });

  test('a click outside a round crop gives the largest round crop', async ({ page }) => {
    const image = await open(page, null, { shape: 'circle', rotation: false });
    await editor(page).evaluate(async (el) => {
      const session = (el as unknown as EditorHandle).getSession();
      session.dispatch({
        type: 'crop.set',
        id: 'small',
        rect: { x: 0.4, y: 0.35, width: 0.2, height: 0.3 },
      });
      await session.whenIdle();
    });
    await expect.poll(async () => (await crop(page)).rect.width).toBeCloseTo(0.2, 9);
    const p = at(image, 0.05, 0.5);
    await page.mouse.click(p.x, p.y);
    await expect.poll(async () => (await crop(page)).rect.height).toBeCloseTo(1, 9);
    expect((await crop(page)).rect.width).toBeCloseTo(80 / 120, 9);
  });

  test('where the frame may leave the image, a turn lands on the frame that it showed', async ({
    page,
  }) => {
    await open(page, { x: 0, y: 0, width: 1, height: 0.2 }, { outside: 'allow' });
    await zoomOut(page);
    const whole = await boxOf(page, '[data-handle="move"]');
    const input = editor(page).locator('sealpixel-slider[data-param="rotation"] input');
    const set = (events: string[]) =>
      input.evaluate((el, names) => {
        (el as HTMLInputElement).value = '40';
        for (const name of names) el.dispatchEvent(new Event(name, { bubbles: true }));
      }, events);
    await set(['input']);
    await canvasStill(page);
    const held = await boxOf(page, '[data-handle="move"]');
    expect(await previewWidth(page)).toBe(120);
    await set(['change']);
    await expect.poll(() => previewWidth(page)).not.toBe(120);
    const landed = await boxOf(page, '[data-handle="move"]');
    // The wide frame has no room in the box at 40°, so it is smaller, about
    // its centre, and the log has the frame that the slide showed.
    expect(held.width).toBeLessThan(whole.width * 0.97);
    expect(Math.abs(landed.width - held.width)).toBeLessThan(1.5);
    expect(Math.abs(centreOf(landed).x - centreOf(held).x)).toBeLessThan(1.5);
    expect(Math.abs(centreOf(landed).y - centreOf(held).y)).toBeLessThan(1.5);
    const { rect } = await crop(page);
    expect(rect.x + rect.width).toBeLessThanOrEqual(1 + 1e-9);
  });

  test('after a turn that leaves the image out of the view, the view glides back', async ({
    page,
  }) => {
    await open(page, aside);
    await editor(page)
      .locator('sealpixel-slider[data-param="rotation"] input')
      .evaluate((input) => {
        const el = input as HTMLInputElement;
        el.value = '35';
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
    await expect.poll(() => previewWidth(page)).not.toBe(120);
    const content = editor(page).locator('sealpixel-stage .content');
    const still = () =>
      content.evaluate((c) =>
        Promise.all(c.getAnimations().map((a) => a.finished)).then(() => undefined),
      );
    // The glide starts one frame after the render lands.
    await page.waitForTimeout(100);
    await still();
    const before = centreOf(await boxOf(page, '[data-handle="move"]'));
    // A wheel step of one pixel moves the view by one pixel at most: no jump.
    const stage = (await editor(page).locator('sealpixel-stage').boundingBox()) as Rect;
    await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
    await page.mouse.wheel(0, 1);
    await still();
    const after = centreOf(await boxOf(page, '[data-handle="move"]'));
    expect(Math.abs(after.x - before.x)).toBeLessThan(2);
    expect(Math.abs(after.y - before.y)).toBeLessThan(2);
  });

  test('a second finger stops a new frame, and the two fingers zoom the stage', async ({
    page,
    browserName,
  }) => {
    // Real touches come from the DevTools protocol, which only Chromium has.
    test.skip(browserName !== 'chromium', 'needs touch input from the DevTools protocol');
    const image = await open(page, middle);
    const before = await history(page).inputValue();
    const zoom = () =>
      editor(page)
        .locator('sealpixel-stage')
        .evaluate((s) => (s as unknown as { zoom: number }).zoom);
    const startZoom = await zoom();
    const client = await page.context().newCDPSession(page);
    const touch = (
      type: 'touchStart' | 'touchMove' | 'touchEnd',
      points: { x: number; y: number }[],
    ) =>
      client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: points.map((p, id) => ({ x: Math.round(p.x), y: Math.round(p.y), id })),
      });
    const first = at(image, 0.02, 0.5);
    await touch('touchStart', [first]);
    await touch('touchMove', [at(image, 0.1, 0.8)]);
    await expect(svg(page).locator('[data-crop-grid]')).toHaveCount(1);
    await touch('touchStart', [at(image, 0.1, 0.8), at(image, 0.12, 0.7)]);
    await expect(svg(page).locator('[data-crop-grid]')).toHaveCount(0);
    // The fingers move apart.
    await touch('touchMove', [at(image, 0.02, 0.9), at(image, 0.4, 0.4)]);
    await touch('touchMove', [at(image, 0.0, 0.95), at(image, 0.6, 0.2)]);
    await expect.poll(zoom).toBeGreaterThan(startZoom);
    await touch('touchEnd', []);
    expect((await crop(page)).rect).toEqual(middle);
    await expect(history(page)).toHaveValue(before);
  });
});
