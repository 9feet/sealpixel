import { expect, test } from 'bun:test';
import { checkGoldens } from './shared.mjs';

test('bun: every golden hash matches', async () => {
  const { outcomes, failures } = await checkGoldens();
  expect(outcomes.length).toBeGreaterThan(0);
  expect(failures).toBe('');
});
