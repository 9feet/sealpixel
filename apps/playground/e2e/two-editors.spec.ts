import { expect, type Locator, type Page, test } from '@playwright/test';

/**
 * A second editor next to the playground's own, with the same plugins and the
 * same fixture. The built-in tools are shared objects, so this checks that
 * their transient state is not.
 */
async function twoEditors(page: Page): Promise<[Locator, Locator]> {
  await page.goto('/?restore=0');
  await page.getByRole('button', { name: 'Load fixture' }).click();
  const a = page.locator('#editor');
  await expect(a.locator('sealpixel-nav [part="dimensions"]')).toHaveText(/Output 120 by 80/);
  await page.evaluate(async () => {
    const first = document.getElementById('editor') as HTMLElement & {
      plugins: unknown;
      renderer: unknown;
    };
    const second = document.createElement('sealpixel-editor') as typeof first & {
      src: unknown;
    };
    second.id = 'second';
    second.setAttribute('theme', 'dark');
    second.style.cssText = 'display:block;height:480px;';
    second.plugins = first.plugins;
    first.after(second);
    const res = await fetch('/fixtures/landscape-120x80.png');
    second.src = new File([await res.blob()], 'landscape.png', { type: 'image/png' });
  });
  const b = page.locator('#second');
  await expect(b.locator('sealpixel-nav [part="dimensions"]')).toHaveText(/Output 120 by 80/);
  return [a, b];
}

async function drawRegion(page: Page, ed: Locator) {
  const canvas = ed.locator('sealpixel-stage svg [data-canvas]');
  await canvas.scrollIntoViewIfNeeded();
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
  await expect(ed.locator('sealpixel-stage svg [data-region]')).toHaveCount(1);
}

test.describe('two editors on one page', () => {
  test('a redact mode pick stays in its editor', async ({ page }) => {
    const [a, b] = await twoEditors(page);
    await a.locator('sealpixel-toolbar [data-tool="redact"]').click();
    await a.locator('[data-mode="pixelate"]').click();
    await expect(a.locator('[data-mode="pixelate"]')).toHaveJSProperty('pressed', true);
    await b.locator('sealpixel-toolbar [data-tool="redact"]').click();
    await expect(b.locator('[data-mode="mosaic"]')).toHaveJSProperty('pressed', true);
    await expect(b.locator('[data-mode="pixelate"]')).toHaveJSProperty('pressed', false);
  });

  test('a selection in one editor does not change the selection in the other', async ({ page }) => {
    const [a, b] = await twoEditors(page);
    await a.locator('sealpixel-toolbar [data-tool="redact"]').click();
    await drawRegion(page, a);
    const regionA = a.locator('sealpixel-stage svg [data-region]');
    await expect(regionA).toHaveAttribute('aria-pressed', 'true');

    await b.locator('sealpixel-toolbar [data-tool="redact"]').click();
    await drawRegion(page, b);
    await expect(b.locator('sealpixel-stage svg [data-region]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // Leaving the tool in B drops B's selection, and must not touch A's.
    await b.locator('sealpixel-toolbar [data-tool="crop"]').click();

    // A new mode in A applies to its selected region: one more op in A's history.
    await a.locator('[data-mode="blur"]').click();
    await expect(regionA).toHaveAttribute('aria-pressed', 'true');
    await expect(a.locator('sealpixel-nav input[type="range"]')).toHaveValue('2');
  });
});
