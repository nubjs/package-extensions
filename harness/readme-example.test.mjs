import test from 'node:test';
import assert from 'node:assert/strict';

import YAML from 'yaml';

import { readmeExample } from './readme-example.mjs';

const dependency = (...names) => ({ dependencies: Object.fromEntries(names.map((name) => [name, '*'])) });
const peers = (...names) => ({
  peerDependencies: Object.fromEntries(names.map((name) => [name, '*'])),
  peerDependenciesMeta: Object.fromEntries(names.map((name) => [name, { optional: true }])),
});
const example = (shown, packageExtensions, { yarnKeys = [], downloads = {} } = {}) =>
  readmeExample(YAML.stringify(shown), { packageExtensions, yarnKeys }, downloads);

const shown = { 'dep-shown@*': dependency('a'), 'peer-shown@*': peers('react', 'vue') };
const others = { 'dep-other@*': dependency('b'), 'peer-other@*': peers('c', 'd') };
const downloads = { 'dep-other': 9, 'peer-other': 9 };

test('an entry already shown stays while the dataset has it', () => {
  const block = example(shown, { ...others, ...shown }, { downloads });
  assert.deepEqual(YAML.parse(block), shown);
  assert.equal(readmeExample(block, { packageExtensions: { ...others, ...shown }, yarnKeys: [] }, downloads), block);
});

test('an entry that left gives way to the most downloaded short one, never one of Yarn’s or one for older versions', () => {
  const block = example(
    shown,
    {
      ...others,
      'dep-small@*': dependency('b'),
      'dep-two@*': dependency('b', 'c'),
      'dep-fixed@<2.0.0': dependency('b'),
      'peer-long@*': peers('c', 'd', 'e'),
      'yarn-dep@*': dependency('b'),
      'yarn-peer@*': peers('c', 'd'),
    },
    { yarnKeys: ['yarn-dep@*', 'yarn-peer@*'], downloads: { ...downloads, 'dep-two': 99, 'dep-fixed': 99, 'peer-long': 99, 'yarn-dep': 99, 'yarn-peer': 99 } }
  );
  assert.deepEqual(YAML.parse(block), others);
});

test('a shown entry that gained peers lists the ones it showed and says so', () => {
  const block = example(shown, { ...shown, 'peer-shown@*': peers('preact', 'react', 'solid-js', 'vue') });
  assert.deepEqual(YAML.parse(block), shown);
  assert.match(block, /# 2 of its 4 optional peers/);
});

test('a dataset with no such entry writes nothing', () => {
  assert.equal(example(shown, { 'dep-shown@*': dependency('a') }), null);
});
