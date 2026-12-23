import assert from 'node:assert/strict';
import test from 'node:test';
import { rangesWhere } from './older-versions.mjs';

const ranges = (releases) => rangesWhere(Object.keys(releases), (version) => releases[version] === 'needs it');

test('a range lies between the releases that do not need it', () => {
  assert.deepEqual(ranges({ '1.0.0': 'no import', '1.1.0': 'needs it', '1.2.0': 'needs it', '1.3.0': 'declared' }), ['>1.0.0 <1.3.0']);
});

test('a package that always needed it has no lower bound', () => {
  assert.deepEqual(ranges({ '1.0.0': 'needs it', '1.1.0': 'declared' }), ['<1.1.0']);
});

test('a fix for an older major gets a range of its own', () => {
  const releases = { '2.5.0': 'needs it', '2.5.1': 'declared', '3.0.0': 'needs it', '3.1.0': 'declared' };
  assert.deepEqual(ranges(releases), ['<2.5.1', '>2.5.1 <3.1.0']);
});
