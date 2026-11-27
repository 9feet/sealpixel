import { expect, type Page, test } from '@playwright/test';

const editor = (page: Page) => page.locator('sealpixel-editor');
const badge = (page: Page) => editor(page).locator('sealpixel-toolbar [data-tool="assist"] .badge');
const history = (page: Page) => editor(page).locator('sealpixel-nav input[type="range"]');

async function loadFixture(page: Page, query: string) {
  await page.goto(`/?restore=0&detector=fake${query}`);
  await page.getByRole('button', { name: 'Load fixture' }).click();
  await expect(editor(page).locator('sealpixel-stage canvas')).toBeVisible();
  await expect(editor(page).locator('sealpixel-nav [part="dimensions"]')).toHaveText(
    /Output 120 by 80/,
  );
}

/** The five keys of a hand-drawn rectangle, and nothing else. */
const REDACT_ADD_KEYS = ['amount', 'id', 'mode', 'region', 'type'];

test.describe('assist', () => {
  test('proposes on selection, accepts one, rejects one, forgets on reload', async ({ page }) => {
    await loadFixture(page, '');
    // No detection before the tool is selected.
    await expect(badge(page)).toHaveCount(0);
    await editor(page).locator('sealpixel-toolbar [data-tool="assist"]').click();
    const boxes = editor(page).locator('sealpixel-stage svg [data-suggestion]');
    await expect(boxes).toHaveCount(2);
    await expect(editor(page).locator('[data-status="done"]')).toBeVisible();

    await editor(page).locator('sealpixel-stage svg [data-action="accept"]').first().click();
    await expect(history(page)).toHaveValue('1');
    await expect(boxes).toHaveCount(1);
    const log = JSON.parse(await page.locator('#json').inputValue()) as {
      log: { ops: Record<string, unknown>[] };
    };
    expect(log.log.ops).toHaveLength(1);
    expect(Object.keys(log.log.ops[0] as object).sort()).toEqual(REDACT_ADD_KEYS);
    expect(log.log.ops[0]).toMatchObject({ type: 'redact.add', region: { kind: 'rect' } });

    await editor(page).locator('sealpixel-stage svg [data-action="reject"]').first().click();
    await expect(boxes).toHaveCount(0);
    await expect(history(page)).toHaveValue('1');

    // A new source forgets the suggestions and the badge.
    await page.getByRole('button', { name: 'Load fixture' }).click();
    await expect(editor(page).locator('sealpixel-stage canvas')).toBeVisible();
    await editor(page).locator('sealpixel-toolbar [data-tool="crop"]').click();
    await expect(badge(page)).toHaveCount(0);
  });

  test('with run=load the badge shows the count while another tool is active', async ({ page }) => {
    await loadFixture(page, '&run=load');
    await expect(editor(page).locator('sealpixel-toolbar [data-tool="crop"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(badge(page)).toHaveText('2');
    await editor(page).locator('sealpixel-toolbar [data-tool="assist"]').click();
    await editor(page).locator('[data-action="accept-all"]').click();
    await expect(history(page)).toHaveValue('2');
    await expect(badge(page)).toHaveCount(0);
  });
});
