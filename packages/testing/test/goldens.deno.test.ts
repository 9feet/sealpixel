import { assert, assertEquals } from 'jsr:@std/assert@1';
import { checkGoldens } from './shared.mjs';

Deno.test('deno: every golden hash matches', async () => {
  const { outcomes, failures } = await checkGoldens();
  assert(outcomes.length > 0, 'no golden cases found');
  assertEquals(failures, '');
});
