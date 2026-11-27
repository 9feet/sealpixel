import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkGoldens } from './shared.mjs';

test('node: every golden hash matches', async () => {
  const { outcomes, failures } = await checkGoldens();
  assert.ok(outcomes.length > 0, 'no golden cases found');
  assert.equal(failures, '');
});
