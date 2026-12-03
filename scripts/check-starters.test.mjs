// Tests for the version comparison in scripts/check-starters.mjs.
//
//   node --test scripts/check-starters.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareVersions } from './check-starters.mjs';

test('orders release candidates by number, not by text', () => {
  assert.ok(compareVersions('1.0.0-rc.9', '1.0.0-rc.10') < 0);
  assert.ok(compareVersions('1.0.0-rc.24', '1.0.0-rc.23') > 0);
});

test('puts a release after its prereleases', () => {
  assert.ok(compareVersions('1.0.0', '1.0.0-rc.23') > 0);
  assert.ok(compareVersions('1.0.0-rc.23', '1.0.0') < 0);
});

test('compares the version core first', () => {
  assert.ok(compareVersions('1.0.1-rc.1', '1.0.0') > 0);
  assert.ok(compareVersions('2.0.0', '10.0.0') < 0);
});

test('keeps every hyphen of a prerelease', () => {
  assert.ok(compareVersions('1.0.0-rc-2', '1.0.0-rc-10') !== 0);
});

test('finds equal versions equal', () => {
  assert.equal(compareVersions('1.0.0-rc.23', '1.0.0-rc.23'), 0);
});
