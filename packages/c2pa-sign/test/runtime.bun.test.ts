import { expect, test } from 'bun:test';
import { smoke } from './shared.mjs';

test('bun: signs with the local signer and reads the file back', async () => {
  const { state, actions, failures, version } = await smoke();
  expect(state).toBe('Valid');
  expect(actions[0]).toBe('c2pa.opened');
  expect(actions).toContain('c2pa.cropped');
  expect(failures).toEqual(['signingCredential.untrusted']);
  expect(version).toMatch(/^\d+\.\d+\.\d+/);
});
