import { assertEquals } from 'jsr:@std/assert@1';
import { smoke } from './shared.mjs';

Deno.test('deno: createRenderer renders the golden hashes', async () => {
  for (const { id, hash, expected } of await smoke()) assertEquals(hash, expected, id);
});
