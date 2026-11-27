import { expect, test } from '@playwright/test';

test('the worker renderer exports every golden with the recorded hash', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/packages/testing/browser/worker.html');
  const results = await page.evaluate(
    () =>
      (
        window as unknown as {
          __sealpixelWorker: Promise<{ id: string; hash: string; expected: string }[]>;
        }
      ).__sealpixelWorker,
  );
  expect(errors).toEqual([]);
  expect(results.length).toBeGreaterThan(0);
  for (const r of results) expect(r.hash, r.id).toBe(r.expected);
});
