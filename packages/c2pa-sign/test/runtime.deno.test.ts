import { assertEquals, assertMatch } from 'jsr:@std/assert@1';
import { smoke } from './shared.mjs';

Deno.test('deno: signs with the local signer and reads the file back', async () => {
  const { state, actions, failures, version } = await smoke();
  assertEquals(state, 'Valid');
  assertEquals(actions[0], 'c2pa.opened');
  assertEquals(actions.includes('c2pa.cropped'), true);
  assertEquals(failures, ['signingCredential.untrusted']);
  assertMatch(version, /^\d+\.\d+\.\d+/);
});
