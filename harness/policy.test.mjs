import assert from 'node:assert/strict';
import test from 'node:test';
import { extensionFor } from './policy.mjs';

// `@huggingface/transformers` was published with this dependency once. It added a
// second copy next to the one `onnxruntime-node` pins, and constructing a tensor from
// the package's own `ort_tensor` threw.
test('onnxruntime-common stays an optional peer, whatever an override says', () => {
  const pkg = '@huggingface/transformers';
  const row = { package: pkg, target: 'onnxruntime-common', class: 'runtime' };
  const overrides = { [pkg]: { 'onnxruntime-common': { field: 'dependency', why: 'the import throws without it' } } };
  assert.deepEqual(extensionFor(pkg, [row], overrides), {
    peerDependencies: { 'onnxruntime-common': '*' },
    peerDependenciesMeta: { 'onnxruntime-common': { optional: true } },
  });
});
