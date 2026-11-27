import { expect, type Page, test } from '@playwright/test';

const editor = (page: Page) => page.locator('sealpixel-editor');
const content = (page: Page) => editor(page).locator('sealpixel-stage .content');
/** `0s` when the transform is applied at once, the glide duration when it animates. */
const glide = (page: Page) => content(page).evaluate((e) => getComputedStyle(e).transitionDuration);

async function loadFixture(page: Page) {
  await page.goto('/?restore=0');
  await page.getByRole('button', { name: 'Load fixture' }).click();
  await expect(editor(page).locator('sealpixel-stage canvas')).toBeVisible();
}

async function zoomIn(page: Page, box: { x: number; y: number; width: number; height: number }) {
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -600);
  await page.keyboard.up('Control');
}

test.describe('motion', () => {
  /**
   * The stage animates a view the user asked for and never one their finger is
   * already moving, so a pinch, a wheel or a drag can never lag behind the
   * pointer by the length of an animation.
   */
  test('the stage glides to a fit and hands control straight back to a gesture', async ({
    page,
  }) => {
    await loadFixture(page);
    const stage = editor(page).locator('sealpixel-stage');
    const box = (await stage.boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };

    // The first fit after loading places the image; it must not slide in.
    expect(await glide(page)).toBe('0s');

    await zoomIn(page, box);
    expect(await glide(page)).toBe('0s');

    // The badge asks for a fit, so that one glides.
    await stage.locator('[part="status"]').click();
    expect(await glide(page)).toBe('0.32s');

    // The next wheel zoom takes over in the same update.
    await zoomIn(page, box);
    expect(await glide(page)).toBe('0s');
  });

  test('reduced motion stops the glide and the control transitions', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await loadFixture(page);
    const stage = editor(page).locator('sealpixel-stage');
    const box = (await stage.boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    await zoomIn(page, box);
    await stage.locator('[part="status"]').click();
    expect(await glide(page)).toBe('0s');

    const icon = editor(page).locator('sealpixel-toolbar [data-tool="crop"] .icon');
    expect(await icon.evaluate((e) => getComputedStyle(e).transitionProperty)).toBe('none');
  });

  test('the active tool pill springs and the panel rows rise without fading', async ({ page }) => {
    await loadFixture(page);
    await editor(page).locator('sealpixel-toolbar [data-tool="finetune"]').click();

    const icon = editor(page).locator('sealpixel-toolbar [data-tool="finetune"] .icon');
    const pill = await icon.evaluate((e) => {
      const s = getComputedStyle(e);
      return {
        duration: s.transitionDuration.split(',')[0].trim(),
        easing: s.transitionTimingFunction,
        shadow: s.boxShadow,
      };
    });
    expect(pill.duration).toBe('0.2s');
    expect(pill.easing).toContain('cubic-bezier(0.34, 1.4, 0.64, 1)');
    expect(pill.shadow).not.toBe('none');

    // A fade would hand a contrast audit text at partial opacity; the rows only move.
    const row = editor(page).locator('sealpixel-slider').first();
    expect(await row.evaluate((e) => getComputedStyle(e).animationName)).toBe('sealpixel-panel-in');
    expect(await row.evaluate((e) => getComputedStyle(e).opacity)).toBe('1');
  });
});
