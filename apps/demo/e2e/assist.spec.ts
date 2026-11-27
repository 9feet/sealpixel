import { expect, type Page, test } from '@playwright/test';

const editor = (page: Page) => page.locator('sealpixel-editor');
const isAsset = (url: string) => url.includes('/ort/') || url.includes('/models/');

async function loaded(page: Page) {
  await expect(editor(page).locator('sealpixel-stage canvas')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('stage-1')).toHaveText(/4000 × 3000/, { timeout: 60_000 });
}

test('by default the runtime and the model are fetched as the photo loads', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto('/assist');
  await loaded(page);
  // No click: run=load is the page's default. No wait for the detection
  // itself: the model's timing is not something CI asserts.
  await expect.poll(() => requests.some(isAsset), { timeout: 30_000 }).toBe(true);
  await expect(editor(page).locator('sealpixel-toolbar [data-tool="crop"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('with run=select nothing of the runtime or the model loads before the tool is selected', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto('/assist?run=select');
  await loaded(page);
  await expect(editor(page).locator('sealpixel-toolbar [data-tool="crop"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(requests.filter(isAsset)).toEqual([]);
  await expect(page.getByTestId('stage-2')).toHaveText('Nothing yet');

  // Selecting the tool is what starts the fetch. No wait for the detection
  // itself: the model's timing is not something CI asserts.
  await editor(page).locator('sealpixel-toolbar [data-tool="assist"]').click();
  await expect.poll(() => requests.some(isAsset), { timeout: 30_000 }).toBe(true);
});

test('with the fake detector and run=load: badge, accept all, local download', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto('/assist?detector=fake&run=load');
  await loaded(page);
  const badge = editor(page).locator('sealpixel-toolbar [data-tool="assist"] .badge');
  await expect(badge).toHaveText('1', { timeout: 30_000 });
  await expect(page.getByTestId('stage-2')).toHaveText('1 plate');

  await editor(page).locator('sealpixel-toolbar [data-tool="assist"]').click();
  await editor(page).locator('[data-action="accept-all"]').click();
  await expect(badge).toHaveCount(0);
  await expect(page.getByTestId('stage-3')).toHaveText('1 region');
  // The <pre> sits in a closed <details>, so read its text, not its rendering.
  const json = await page.getByTestId('log-json').evaluate((el) => el.textContent ?? '');
  const log = JSON.parse(json) as { ops: Record<string, unknown>[] };
  expect(log.ops).toHaveLength(1);
  expect(Object.keys(log.ops[0] as object).sort()).toEqual([
    'amount',
    'id',
    'mode',
    'region',
    'type',
  ]);

  const downloadPromise = page.waitForEvent('download', { timeout: 120_000 });
  await editor(page).locator('sealpixel-nav [part="download"]').click();
  expect((await downloadPromise).suggestedFilename()).toMatch(
    /^plates-4000x3000-[0-9a-f]{8}\.png$/,
  );
  await expect(page.getByTestId('stage-4')).toHaveText(/4000 × 3000/, { timeout: 120_000 });
  // The fake detector needs no runtime, and the page never asked for one.
  expect(requests.filter(isAsset)).toEqual([]);
});
