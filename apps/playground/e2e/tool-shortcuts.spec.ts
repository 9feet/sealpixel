import { expect, type Page, test } from '@playwright/test';

const editor = (page: Page) => page.locator('sealpixel-editor');
const dimensions = (page: Page) => editor(page).locator('sealpixel-nav [part="dimensions"]');
const activeTool = (page: Page) =>
  editor(page).evaluate((el) => (el as unknown as { activeTool: string | null }).activeTool);

async function loadFixture(page: Page) {
  await page.goto('/?restore=0');
  await page.getByRole('button', { name: 'Load fixture' }).click();
  await expect(editor(page).locator('sealpixel-stage canvas')).toBeVisible();
  await expect(dimensions(page)).toHaveText(/Output 120 by 80/);
}

async function handleCentre(page: Page) {
  // After a tool change, the stage keeps the overlay of the tool before until
  // the new preview is there. That overlay takes no pointer.
  const box = await editor(page)
    .locator('sealpixel-stage svg.overlay:not(.inert) [data-handle="se"]')
    .boundingBox();
  if (!box) throw new Error('no crop handle');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Drags the lower right crop handle up and to the left. */
async function dragHandle(page: Page) {
  const { x, y } = await handleCentre(page);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 40, y - 30, { steps: 4 });
  await page.mouse.up();
}

const pick = (page: Page, id: string) =>
  editor(page).locator(`sealpixel-toolbar [data-tool="${id}"]`).click();

test.describe('tool shortcuts', () => {
  test('C makes crop the active tool and Enter goes back to the tool before it', async ({
    page,
  }) => {
    await loadFixture(page);
    await pick(page, 'filter');
    await page.keyboard.press('c');
    await expect.poll(() => activeTool(page)).toBe('crop');
    await page.keyboard.press('Enter');
    await expect.poll(() => activeTool(page)).toBe('filter');
  });

  test('Enter goes to the first other tool when no tool was active before', async ({ page }) => {
    await loadFixture(page);
    // Crop is the first tool, so it is active from the load.
    await expect.poll(() => activeTool(page)).toBe('crop');
    await editor(page)
      .locator('sealpixel-stage')
      .click({ position: { x: 20, y: 20 } });
    await page.keyboard.press('Enter');
    await expect.poll(() => activeTool(page)).toBe('finetune');
  });

  test('a key with a modifier does not make a tool active', async ({ page }) => {
    await loadFixture(page);
    await pick(page, 'filter');
    await page.keyboard.press('Shift+c');
    await page.keyboard.press('Alt+c');
    await page.waitForTimeout(150);
    expect(await activeTool(page)).toBe('filter');
  });

  test('Enter leaves the tool after a click on a button, and the button does not act again', async ({
    page,
  }) => {
    await loadFixture(page);
    await pick(page, 'filter');
    await pick(page, 'crop');
    await editor(page).locator('[data-action="rotate-right"]').click();
    await expect(dimensions(page)).toHaveText(/Output 80 by 120/);
    // The click does not leave the focus on the button.
    await expect(editor(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(() => activeTool(page)).toBe('filter');
    await expect(dimensions(page)).toHaveText(/Output 80 by 120/);
  });

  test('Enter works a focused button', async ({ page }) => {
    await loadFixture(page);
    await pick(page, 'filter');
    await pick(page, 'crop');
    const button = editor(page).locator('[data-action="rotate-right"] button');
    await button.focus();
    await expect(button).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dimensions(page)).toHaveText(/Output 80 by 120/);
    expect(await activeTool(page)).toBe('crop');
  });

  test('Enter leaves the tool after a drag on the stage', async ({ page }) => {
    await loadFixture(page);
    await pick(page, 'filter');
    await pick(page, 'crop');
    await dragHandle(page);
    await expect(dimensions(page)).not.toHaveText(/Output 120 by 80/);
    await page.keyboard.press('Enter');
    await expect.poll(() => activeTool(page)).toBe('filter');
  });

  test('Enter on the aspect menu leaves the tool, and a letter stays with the menu', async ({
    page,
  }) => {
    await loadFixture(page);
    await pick(page, 'filter');
    await pick(page, 'crop');
    const aspect = editor(page).locator('select[data-field="aspect"]');
    await aspect.focus();
    await page.keyboard.press('f');
    await page.waitForTimeout(150);
    expect(await activeTool(page)).toBe('crop');
    await page.keyboard.press('Enter');
    await expect.poll(() => activeTool(page)).toBe('filter');
  });

  test('Enter after the first drag reaches the editor, not the page', async ({ page }) => {
    await loadFixture(page);
    // The focus is still on the button of the page that loaded the image.
    await dragHandle(page);
    await expect(dimensions(page)).not.toHaveText(/Output 120 by 80/);
    await page.keyboard.press('Enter');
    await expect.poll(() => activeTool(page)).toBe('finetune');
    // The page button did not load the image again.
    await expect(dimensions(page)).not.toHaveText(/Output 120 by 80/);
  });

  test('the focus stays in the editor when a key changes the tool', async ({ page }) => {
    await loadFixture(page);
    await pick(page, 'filter');
    await pick(page, 'crop');
    await editor(page).locator('sealpixel-stage [data-handle="se"]').focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => activeTool(page)).toBe('filter');
    await expect.poll(() => editor(page).evaluate((el) => el.matches(':focus-within'))).toBe(true);
    await page.keyboard.press('c');
    await expect.poll(() => activeTool(page)).toBe('crop');
  });

  test('a key does not cut a drag off', async ({ page }) => {
    await loadFixture(page);
    await pick(page, 'filter');
    await pick(page, 'crop');
    const { x, y } = await handleCentre(page);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 40, y - 30, { steps: 4 });
    await page.keyboard.press('Enter');
    expect(await activeTool(page)).toBe('crop');
    await page.mouse.up();
    await expect(dimensions(page)).not.toHaveText(/Output 120 by 80/);
    await page.keyboard.press('Enter');
    await expect.poll(() => activeTool(page)).toBe('filter');
  });

  test('Enter leaves the tool after a right mouse button press with no release', async ({
    page,
  }) => {
    await loadFixture(page);
    await pick(page, 'filter');
    await pick(page, 'crop');
    const { x, y } = await handleCentre(page);
    await page.mouse.move(x - 60, y - 60);
    // A context menu can take the release, so the test sends none.
    await page.mouse.down({ button: 'right' });
    await page.keyboard.press('Enter');
    await expect.poll(() => activeTool(page)).toBe('filter');
    await page.mouse.up({ button: 'right' });
  });
});
