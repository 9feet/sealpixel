import { expect, test } from 'bun:test';
import { smoke } from './shared.mjs';

test('bun: createRenderer renders the golden hashes', async () => {
  for (const { id, hash, expected } of await smoke())
    expect(`${id} ${hash}`).toBe(`${id} ${expected}`);
});
