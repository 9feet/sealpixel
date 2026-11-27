import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

interface Outcome {
  id: string;
  expected: string;
  actual: string;
  ok: boolean;
}

const goldens = JSON.parse(
  readFileSync(join(import.meta.dirname, '..', '..', '..', 'fixtures', 'goldens.json'), 'utf8'),
) as { cases: { id: string; hash: string }[] };

test('every golden renders to the same hash as on Node', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/packages/testing/browser/index.html');
  const result = await page.evaluate(
    () =>
      (window as unknown as { __sealpixelParity: Promise<{ outcomes: Outcome[] }> })
        .__sealpixelParity,
  );
  expect(errors).toEqual([]);
  expect(result.outcomes.length).toBe(goldens.cases.length);
  for (const outcome of result.outcomes) {
    const golden = goldens.cases.find((c) => c.id === outcome.id);
    expect(golden, outcome.id).toBeDefined();
    expect(outcome.actual, outcome.id).toBe(golden?.hash);
    expect(outcome.ok, outcome.id).toBe(true);
  }
});
