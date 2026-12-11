import { expect, type Page, test } from '@playwright/test';

const editor = (page: Page) => page.locator('#editor');

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Region {
  kind: string;
  rect: Box;
  rotation?: number;
}

interface EditorHandle {
  getSession: () => {
    dispatch: (op: unknown) => void;
    whenIdle: () => Promise<void>;
    getDocument: () => {
      redact: { regions: { region: Region }[] };
      annotate: { shapes: { shape: Region }[] };
    };
  };
}

/** One sample of the stage per animation frame. */
interface Sample {
  /** The size of the canvas bitmap. */
  width: number;
  height: number;
  /** The box of the canvas on screen. */
  box: Box;
  /** True when a crop handle can take the pointer. */
  liveHandle: boolean;
}

const pick = (page: Page, id: string) =>
  editor(page).locator(`sealpixel-toolbar [data-tool="${id}"]`).click();

async function load(page: Page) {
  await page.goto('/?restore=0');
  await page.getByRole('button', { name: 'Load fixture' }).click();
  await expect(editor(page).locator('sealpixel-stage canvas')).toBeVisible();
}

async function idle(page: Page) {
  await editor(page).evaluate((el) => (el as unknown as EditorHandle).getSession().whenIdle());
}

/** Sets the crop of the 120 by 80 fixture through the session. */
async function setCrop(page: Page, crop: Record<string, unknown>) {
  await editor(page).evaluate(async (el, patch) => {
    const session = (el as unknown as EditorHandle).getSession();
    session.dispatch({ type: 'crop.set', id: 'crop', ...patch });
    await session.whenIdle();
  }, crop);
}

/**
 * Records the stage on each animation frame from now on. The record is the
 * only way to see a state that lasts for one frame: a check after the change
 * comes too late.
 */
async function record(page: Page) {
  await editor(page).evaluate((el) => {
    const stage = el.shadowRoot?.querySelector('sealpixel-stage');
    const root = stage?.shadowRoot;
    const samples: Sample[] = [];
    (window as unknown as { samples: Sample[] }).samples = samples;
    const tick = () => {
      const canvas = root?.querySelector('canvas');
      if (canvas) {
        const r = canvas.getBoundingClientRect();
        samples.push({
          width: canvas.width,
          height: canvas.height,
          box: { x: r.x, y: r.y, width: r.width, height: r.height },
          liveHandle: !!root?.querySelector('svg.overlay:not(.inert) [data-handle="se"]'),
        });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

const samples = (page: Page) =>
  page.evaluate(() => (window as unknown as { samples: Sample[] }).samples);

const stageBox = async (page: Page) =>
  (await editor(page).locator('sealpixel-stage').boundingBox()) as Box;

/** The box of an element in the overlay, relative to the centre of the stage. */
async function fromCentre(page: Page, selector: string) {
  const stage = await stageBox(page);
  const box = (await editor(page).locator(`sealpixel-stage svg ${selector}`).boundingBox()) as Box;
  return {
    x: box.x - (stage.x + stage.width / 2),
    y: box.y - (stage.y + stage.height / 2),
    width: box.width,
    height: box.height,
  };
}

/** Drags on the stage, with the points relative to its centre. */
async function drag(page: Page, from: [number, number], to: [number, number]) {
  const stage = await stageBox(page);
  const cx = stage.x + stage.width / 2;
  const cy = stage.y + stage.height / 2;
  await page.mouse.move(cx + from[0], cy + from[1]);
  await page.mouse.down();
  await page.mouse.move(cx + to[0], cy + to[1], { steps: 5 });
  await page.mouse.up();
}

test.describe('a change of tool', () => {
  test('the result of a crop first shows where the frame is, then moves', async ({ page }) => {
    await load(page);
    await pick(page, 'filter');
    await pick(page, 'crop');
    const handle = editor(page).locator(
      'sealpixel-stage svg.overlay:not(.inert) [data-handle="nw"]',
    );
    const corner = (await handle.boundingBox()) as Box;
    const x = corner.x + corner.width / 2;
    const y = corner.y + corner.height / 2;
    // The upper left corner moves, so the frame is not at the corner of the image.
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 160, y + 120, { steps: 5 });
    await page.mouse.up();
    await idle(page);
    const frame = (await editor(page)
      .locator('sealpixel-stage svg [data-handle="move"]')
      .boundingBox()) as Box;
    const whole = await editor(page)
      .locator('sealpixel-stage canvas')
      .evaluate((c) => (c as HTMLCanvasElement).width);

    await record(page);
    await pick(page, 'filter');
    await idle(page);
    await page.waitForTimeout(600);
    const seen = await samples(page);
    const first = seen.find((s) => s.width !== whole);
    expect(first).toBeDefined();
    if (!first) return;
    // The first frame of the result lies on the frame. Before, it lay at the
    // top left corner of the whole image.
    expect(Math.abs(first.box.x - frame.x)).toBeLessThan(3);
    expect(Math.abs(first.box.y - frame.y)).toBeLessThan(3);
    expect(Math.abs(first.box.width - frame.width)).toBeLessThan(3);
    // Then the result moves: at the end it is in the middle of the stage.
    const stage = await stageBox(page);
    const last = seen[seen.length - 1] as Sample;
    expect(last.box.x + last.box.width / 2).toBeCloseTo(stage.x + stage.width / 2, 0);
    expect(last.box.y + last.box.height / 2).toBeCloseTo(stage.y + stage.height / 2, 0);
    expect(Math.abs(last.box.x - first.box.x)).toBeGreaterThan(20);
  });

  test('the crop frame never lies on the cropped picture', async ({ page }) => {
    await load(page);
    await setCrop(page, { rect: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 } });
    await pick(page, 'filter');
    await idle(page);
    const cropped = await editor(page)
      .locator('sealpixel-stage canvas')
      .evaluate((c) => (c as HTMLCanvasElement).width);

    await record(page);
    await pick(page, 'crop');
    await expect(
      editor(page).locator('sealpixel-stage svg.overlay:not(.inert) [data-handle="se"]'),
    ).toBeVisible();
    await page.waitForTimeout(200);
    const seen = await samples(page);
    // The frame came, and each frame of the record that has it shows the whole image.
    expect(seen.some((s) => s.liveHandle)).toBe(true);
    expect(seen.filter((s) => s.liveHandle && s.width === cropped)).toEqual([]);
  });

  test('the focus leaves a handle of the tool that the user left', async ({ page }) => {
    await load(page);
    await pick(page, 'filter');
    await pick(page, 'crop');
    await editor(page)
      .locator('sealpixel-stage svg.overlay:not(.inert) [data-handle="se"]')
      .focus();
    await page.keyboard.press('Enter');
    await expect
      .poll(() => editor(page).evaluate((el) => el.getAttribute('active-tool') ?? ''))
      .not.toBe('crop');
    // The handle is still on screen for a moment, but a key no longer reaches it.
    expect(
      await editor(page).evaluate(
        (el) => !el.shadowRoot?.querySelector('sealpixel-stage')?.shadowRoot?.activeElement,
      ),
    ).toBe(true);
    expect(await editor(page).evaluate((el) => el.matches(':focus-within'))).toBe(true);
  });
});

test.describe('a tool in image space on a turned crop', () => {
  const tilt = { rect: { x: 0.2, y: 0.2, width: 0.6, height: 0.6 }, rotation: 0.3 };
  const quarter = {
    rect: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 },
    rotation: Math.PI / 2,
    flipX: true,
  };
  const region = (page: Page) =>
    editor(page).evaluate(
      (el) => (el as unknown as EditorHandle).getSession().getDocument().redact.regions[0]?.region,
    );

  test('the picture has the orientation of the result', async ({ page }) => {
    await load(page);
    await setCrop(page, quarter);
    const result = (await editor(page).locator('sealpixel-stage canvas').boundingBox()) as Box;
    // The result of a quarter turn is higher than wide.
    expect(result.height).toBeGreaterThan(result.width);
    await pick(page, 'redact');
    await idle(page);
    const shown = (await editor(page).locator('sealpixel-stage canvas').boundingBox()) as Box;
    // The image before the crop is 120 by 80. The stage shows it turned.
    expect(shown.height / shown.width).toBeCloseTo(120 / 80, 1);
  });

  for (const [name, crop] of [
    ['a tilt', tilt],
    ['a quarter turn with a flip', quarter],
  ] as const) {
    test(`a new redaction is straight on screen and the arrow keys follow the screen: ${name}`, async ({
      page,
    }) => {
      await load(page);
      await setCrop(page, crop);
      await pick(page, 'redact');
      await idle(page);
      await drag(page, [-60, -30], [40, 30]);
      await idle(page);
      // The region on screen is the box of the drag: 100 by 60, not a tilted box.
      const drawn = await fromCentre(page, '[data-region]');
      expect(drawn.x).toBeCloseTo(-60, -1);
      expect(drawn.y).toBeCloseTo(-30, -1);
      expect(drawn.width).toBeCloseTo(100, -1);
      expect(drawn.height).toBeCloseTo(60, -1);
      // In the edit log, a region on a tilted picture has the angle that makes
      // it straight on screen. After a quarter turn its sides change places,
      // and it has no rotation.
      const written = await region(page);
      if (crop === tilt) expect(written?.rotation).toBeCloseTo(-0.3, 6);
      else {
        expect(written && 'rotation' in written).toBe(false);
        expect((written as Region).rect.width * 120).toBeLessThan(
          (written as Region).rect.height * 80,
        );
      }

      await page.keyboard.press('Shift+ArrowRight');
      await page.keyboard.press('Shift+ArrowDown');
      const moved = await fromCentre(page, '[data-region]');
      expect(moved.x - drawn.x).toBeCloseTo(10, 0);
      expect(moved.y - drawn.y).toBeCloseTo(10, 0);
    });
  }

  test('a redaction across a quarter-turned picture is kept', async ({ page }) => {
    await load(page);
    await setCrop(page, { rotation: Math.PI / 2 });
    await pick(page, 'redact');
    await idle(page);
    const canvas = (await editor(page).locator('sealpixel-stage canvas').boundingBox()) as Box;
    // From near one corner of the picture to near the other one.
    const dx = canvas.width / 2 - 6;
    const dy = canvas.height / 2 - 6;
    await drag(page, [-dx, -dy], [dx, dy]);
    await idle(page);
    const written = await region(page);
    expect(written?.kind).toBe('rect');
    expect(written?.rect.x).toBeGreaterThanOrEqual(0);
    expect(written?.rect.y).toBeGreaterThanOrEqual(0);
    expect((written as Region).rect.width).toBeGreaterThan(0.8);
    expect((written as Region).rect.height).toBeGreaterThan(0.8);
  });

  test('the first drag after a change between two tools in image space draws', async ({ page }) => {
    await load(page);
    await pick(page, 'redact');
    await idle(page);
    await pick(page, 'annotate');
    // No wait: the two tools show the same picture, so the new overlay is live at once.
    await drag(page, [-50, -40], [50, 20]);
    await idle(page);
    const count = await editor(page).evaluate(
      (el) => (el as unknown as EditorHandle).getSession().getDocument().annotate.shapes.length,
    );
    expect(count).toBe(1);
  });

  test('a new annotation is straight on screen', async ({ page }) => {
    await load(page);
    await setCrop(page, tilt);
    await pick(page, 'annotate');
    await idle(page);
    await drag(page, [-50, -40], [50, 20]);
    await idle(page);
    const shape = await editor(page).evaluate(
      (el) => (el as unknown as EditorHandle).getSession().getDocument().annotate.shapes[0]?.shape,
    );
    expect(shape?.kind).toBe('rect');
    expect(shape?.rotation).toBeCloseTo(-0.3, 6);
  });

  test('a crop with no turn gives a region with no rotation', async ({ page }) => {
    await load(page);
    await setCrop(page, { rect: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 } });
    await pick(page, 'redact');
    await idle(page);
    await drag(page, [-60, -30], [40, 30]);
    await idle(page);
    const written = await region(page);
    expect(written?.kind).toBe('rect');
    expect(written && 'rotation' in written).toBe(false);
  });
});
