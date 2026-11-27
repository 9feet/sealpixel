import { expect, type Page, test } from '@playwright/test';

const editor = (page: Page) => page.locator('#editor');

interface EditorHandle {
  pluginOptions: unknown;
  getSession: () => {
    dispatch: (op: unknown) => void;
    whenIdle: () => Promise<void>;
    getEditLog: () => { log: { ops: Array<Record<string, unknown>> } };
    getState: () => { preview: { image: { width: number; height: number } } | null };
    registry: { byId: Map<string, { options: { fonts: Array<Record<string, unknown>> } }> };
  };
}

async function loadFixture(page: Page) {
  await page.getByRole('button', { name: 'Load fixture' }).click();
  await expect(editor(page).locator('sealpixel-stage canvas')).toBeVisible();
  await expect(editor(page).locator('sealpixel-nav [part="dimensions"]')).toHaveText(
    /Output 120 by 80/,
  );
}

const history = (page: Page) => editor(page).locator('sealpixel-nav input[type="range"]');
const dimensions = (page: Page) => editor(page).locator('sealpixel-nav [part="dimensions"]');

async function dragOnCanvas(page: Page, x0: number, y0: number, x1: number, y1: number) {
  const canvas = editor(page).locator('sealpixel-stage svg [data-canvas]');
  await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox()) as {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  await page.mouse.move(box.x + box.width * x0, box.y + box.height * y0);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * x1, box.y + box.height * y1, { steps: 6 });
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/?restore=0');
});

test.describe('linked resize', () => {
  test('keeps the aspect of the cropped output, not of the source', async ({ page }) => {
    await loadFixture(page);
    const ed = editor(page);
    // 120 by 80 cropped to the centre square: the output is 80 by 80.
    await ed.evaluate((el) =>
      (el as unknown as EditorHandle).getSession().dispatch({
        type: 'crop.set',
        id: 'square',
        rect: { x: 20 / 120, y: 0, width: 80 / 120, height: 1 },
      }),
    );
    await ed.locator('sealpixel-toolbar [data-tool="resize"]').click();
    await expect(dimensions(page)).toHaveText(/Output 80 by 80/);
    const width = ed.locator('[data-field="width"]');
    const height = ed.locator('[data-field="height"]');
    await expect(width).toHaveValue('80');
    await expect(height).toHaveValue('80');
    await width.fill('40');
    await width.press('Enter');
    await expect(height).toHaveValue('40');
    await expect(dimensions(page)).toHaveText(/Output 40 by 40/);
  });

  test('keeps the aspect of the turned output', async ({ page }) => {
    await loadFixture(page);
    const ed = editor(page);
    await ed.locator('sealpixel-toolbar [data-tool="crop"]').click();
    await ed.locator('[data-action="rotate-right"]').click();
    await expect(dimensions(page)).toHaveText(/Output 80 by 120/);
    await ed.locator('sealpixel-toolbar [data-tool="resize"]').click();
    const width = ed.locator('[data-field="width"]');
    await expect(width).toHaveValue('80');
    await width.fill('40');
    await width.press('Enter');
    await expect(ed.locator('[data-field="height"]')).toHaveValue('60');
    await expect(dimensions(page)).toHaveText(/Output 40 by 60/);
  });
});

test('a circle crop starts and resets as a circle on a landscape source', async ({ page }) => {
  const ed = editor(page);
  await ed.evaluate((el) => {
    (el as unknown as EditorHandle).pluginOptions = { crop: { shape: 'circle', enforce: true } };
  });
  await page.getByRole('button', { name: 'Load fixture' }).click();
  await expect(ed.locator('sealpixel-stage canvas')).toBeVisible();
  // 120 by 80: the untouched crop is the centred 80 by 80 square, not the whole ellipse.
  await expect(dimensions(page)).toHaveText(/Output 80 by 80/);

  await ed.locator('sealpixel-toolbar [data-tool="crop"]').click();
  await ed.evaluate((el) =>
    (el as unknown as EditorHandle).getSession().dispatch({
      type: 'crop.set',
      id: 'small',
      rect: { x: 0, y: 0, width: 0.5, height: 0.75 },
    }),
  );
  await expect(dimensions(page)).toHaveText(/Output 60 by 60/);
  await ed.locator('[data-action="reset"]').click();
  await expect(dimensions(page)).toHaveText(/Output 80 by 80/);
  const last = await ed.evaluate(
    (el) => (el as unknown as EditorHandle).getSession().getEditLog().log.ops.at(-1) ?? {},
  );
  expect(last).toMatchObject({ mask: 'circle', rect: { y: 0, height: 1 } });
  const rect = last.rect as { x: number; width: number };
  expect(rect.width * 120).toBeCloseTo(80, 9);
  expect(rect.x * 120).toBeCloseTo(20, 9);
});

test('the crop tool shows the whole image under a cover resize', async ({ page }) => {
  await loadFixture(page);
  const ed = editor(page);
  await ed.locator('sealpixel-toolbar [data-tool="finetune"]').click();
  await ed.evaluate((el) =>
    (el as unknown as EditorHandle).getSession().dispatch({
      type: 'resize.set',
      id: 'cover',
      width: 80,
      height: 80,
      fit: 'cover',
    }),
  );
  await expect(dimensions(page)).toHaveText(/Output 80 by 80/);
  await ed.locator('sealpixel-toolbar [data-tool="crop"]').click();
  // The gizmo maps the crop rectangle over the preview. Under the resize the
  // preview would be the 80 by 80 cover cut, not the image the rect is in.
  await expect
    .poll(() =>
      ed.evaluate(async (el) => {
        const session = (el as unknown as EditorHandle).getSession();
        await session.whenIdle();
        const image = session.getState().preview?.image;
        return image ? `${image.width}x${image.height}` : null;
      }),
    )
    .toBe('120x80');
});

test('new text uses the first font, defaultText and a size inside sizeRange', async ({ page }) => {
  await loadFixture(page);
  const ed = editor(page);
  await ed.evaluate((el) => {
    const e = el as unknown as EditorHandle;
    // The shipped font under another id: a font list without `font.roboto`.
    const roboto = e.getSession().registry.byId.get('annotate')?.options.fonts[0] ?? {};
    e.pluginOptions = {
      annotate: {
        fonts: [{ ...roboto, id: 'font.brand', label: 'Brand' }],
        defaultText: 'Hello',
        sizeRange: { min: 20, max: 30, step: 1 },
        enforce: true,
      },
    };
  });
  // The session is recreated with the options; the fixture reloads.
  await expect(ed.locator('sealpixel-stage canvas')).toBeVisible();
  await ed.locator('sealpixel-toolbar [data-tool="annotate"]').click();
  await ed.locator('[data-kind="text"]').click();
  await dragOnCanvas(page, 0.1, 0.5, 0.6, 0.8);
  await expect(history(page)).toHaveValue('1');
  const shape = await ed.evaluate((el) => {
    const ops = (el as unknown as EditorHandle).getSession().getEditLog().log.ops;
    return ops.find((op) => op['type'] === 'annotate.add')?.['shape'] as Record<string, unknown>;
  });
  // 80 px of source height would give 12 px, below the configured minimum.
  expect(shape).toMatchObject({ kind: 'text', font: 'font.brand', text: 'Hello', size: 20 });
});

test('undo inside a panel text field is left to the field', async ({ page }) => {
  await loadFixture(page);
  const ed = editor(page);
  await ed.locator('sealpixel-toolbar [data-tool="annotate"]').click();
  await ed.locator('[data-kind="rect"]').click();
  await dragOnCanvas(page, 0.1, 0.1, 0.4, 0.4);
  await expect(history(page)).toHaveValue('1');
  await ed.locator('[data-kind="text"]').click();
  await dragOnCanvas(page, 0.1, 0.5, 0.6, 0.8);
  await expect(history(page)).toHaveValue('2');
  const field = ed.locator('[data-field="text"]');
  await field.click();
  await page.keyboard.type('x');
  await expect(field).toBeFocused();
  await page.keyboard.press('ControlOrMeta+z');
  // The text shape is still there, still selected, and its field keeps focus.
  await expect(field).toBeFocused();
  expect(
    await ed.evaluate((el) =>
      (el as unknown as EditorHandle)
        .getSession()
        .getEditLog()
        .log.ops.map((op) => op['type']),
    ),
  ).toEqual(['annotate.add', 'annotate.add']);
  await expect(history(page)).toHaveValue('2');
  // Outside the field the shortcut still undoes the log.
  await ed.evaluate((el) => (el as HTMLElement).focus());
  await page.keyboard.press('ControlOrMeta+z');
  await expect(history(page)).not.toHaveValue('2');
});

test('an enforced frame palette is the only colour control and keeps alpha', async ({ page }) => {
  await loadFixture(page);
  const ed = editor(page);
  await ed.evaluate((el) => {
    (el as unknown as EditorHandle).pluginOptions = {
      frame: {
        palette: ['#000000', '#00000080'],
        defaults: { style: 'solid', color: '#00000080', thickness: 4, radius: 0 },
        enforce: true,
      },
    };
  });
  // The session is recreated with the options; the fixture reloads.
  await expect(ed.locator('sealpixel-stage canvas')).toBeVisible();
  await ed.locator('sealpixel-toolbar [data-tool="frame"]').click();
  await ed.locator('[data-style="solid"]').click();
  await expect(history(page)).toHaveValue('1');
  // A free colour would fail the palette check, so the panel offers none.
  await expect(ed.locator('[data-swatch="#000000"]')).toBeVisible();
  await expect(ed.locator('[data-field="color"]')).toHaveCount(0);
  const colors = async () =>
    ed.evaluate((el) =>
      (el as unknown as EditorHandle)
        .getSession()
        .getEditLog()
        .log.ops.filter((op) => op['type'] === 'frame.set')
        .map((op) => op['color']),
    );
  // The default with alpha passed the palette check, alpha included.
  expect(await colors()).toEqual([[0, 0, 0, 128 / 255]]);
  await ed.locator('[data-swatch="#000000"]').click();
  await expect(history(page)).toHaveValue('2');
  await ed.locator('[data-swatch="#00000080"]').click();
  await expect(history(page)).toHaveValue('3');
  expect(await colors()).toEqual([
    [0, 0, 0, 128 / 255],
    [0, 0, 0, 1],
    [0, 0, 0, 128 / 255],
  ]);
});
