// Tests for the SPDX and about.toml parsing in scripts/check-npm-licences.mjs.
//
//   node --test scripts/check-npm-licences.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acceptedLicences, satisfies } from './check-npm-licences.mjs';

const accepted = new Set(['MIT', 'Apache-2.0', 'BSD-3-Clause', 'Apache-2.0 WITH LLVM-exception']);

test('accepts a listed licence and rejects another', () => {
  assert.equal(satisfies('MIT', accepted), true);
  assert.equal(satisfies('GPL-3.0', accepted), false);
});

test('OR needs one accepted side, AND needs every side', () => {
  assert.equal(satisfies('(MIT OR GPL-3.0)', accepted), true);
  assert.equal(satisfies('MIT AND GPL-2.0', accepted), false);
  assert.equal(satisfies('(MIT AND Apache-2.0)', accepted), true);
});

test('groups by parentheses, and AND binds tighter than OR', () => {
  assert.equal(satisfies('(GPL-3.0 AND MIT) AND (GPL-2.0 OR MIT)', accepted), false);
  assert.equal(satisfies('(MIT OR Apache-2.0) AND BSD-3-Clause', accepted), true);
  assert.equal(satisfies('MIT AND (BSD-3-Clause OR GPL-3.0)', accepted), true);
  assert.equal(satisfies('(MIT) OR (GPL-3.0)', accepted), true);
  assert.equal(satisfies('GPL-3.0 OR MIT AND GPL-2.0', accepted), false);
});

test('accepts an exception only as listed', () => {
  assert.equal(satisfies('Apache-2.0 WITH LLVM-exception', accepted), true);
  assert.equal(satisfies('MIT WITH Some-exception', accepted), false);
});

test('rejects an expression that does not parse', () => {
  assert.equal(satisfies('(MIT', accepted), false);
  assert.equal(satisfies('MIT)', accepted), false);
  assert.equal(satisfies('MIT OR', accepted), false);
  assert.equal(satisfies('', accepted), false);
});

test('ignores comments in the accepted list', () => {
  const toml = 'accepted = [\n  "MIT", # "GPL-3.0" is not allowed\n  # "AGPL-3.0"\n  "ISC",\n]\n';
  assert.deepEqual([...acceptedLicences(toml)], ['MIT', 'ISC']);
});
