#!/usr/bin/env node
// Write the README's generated parts from the dataset: the opening example and
// every derived number.
//
//   node harness/sync-readme.mjs           # rewrite README.md
//   node harness/sync-readme.mjs --check   # change nothing, fail if it is out of date
//
// The README is checked here and never in `verify.mjs`, which decides whether
// the data ships. The check used to be part of that gate, and one sentence naming
// a package that had left the dataset held back every rebuild for two weeks.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { EXAMPLE, readmeExample } from './readme-example.mjs';
import { readmeFigures, likeSample } from './readme-figures.mjs';

const ROOT = resolve(dirname(new URL(import.meta.url).pathname), '..');
const json = (path) => JSON.parse(readFileSync(resolve(ROOT, path), 'utf8'));
const check = process.argv.includes('--check');
const doc = json('package-extensions.json');

if (doc.corpus.size < 10000) {
  console.log(`README: left alone, it describes a full run and this one scanned ${doc.corpus.size} packages`);
  process.exit(0);
}

const path = resolve(ROOT, 'README.md');
let md = readFileSync(path, 'utf8');
const stale = [];
const broken = [];

/** Replace group 1 of `pattern` with what `generate` makes of it. */
function sync(label, pattern, generate) {
  const m = md.match(new RegExp(pattern, 'd'));
  // Reworded prose. Reported, because guessing where the sentence went would be worse.
  if (!m) return broken.push(`${label}: the README no longer states this, looked for ${pattern}`);
  const now = generate(m[1]);
  if (now === null) return broken.push(`${label}: the dataset has nothing to write here`);
  if (now === m[1]) return;
  const [start, end] = m.indices[1];
  md = md.slice(0, start) + now + md.slice(end);
  stale.push(`${label}: ${JSON.stringify(m[1])} -> ${JSON.stringify(now)}`);
}

sync('opening example', EXAMPLE, (block) => readmeExample(block, doc, json('inputs/downloads.json').packages));
for (const { label, pattern, expected } of readmeFigures(doc, json('docs/yarn-agreement.json'), json('inputs/yarn-extensions.json'))) {
  sync(label, pattern, (was) => likeSample(expected, was));
}

// A key quoted anywhere else is a hand-kept example, which will go stale one day.
for (const key of new Set([...md.matchAll(/"([^"\s]+@\*)"/g)].map((m) => m[1]))) {
  if (!doc.packageExtensions[key]) broken.push(`${key}: quoted in the README and absent from the dataset`);
}

if (!check) writeFileSync(path, md);
for (const line of stale) console.log(`  ${check ? 'stale' : 'wrote'} ${line}`);
for (const line of broken) console.log(check ? `::error file=README.md::${line}` : `  ${line}`);
console.log(`README: ${stale.length} ${check ? 'out of date' : 'updated'}, ${broken.length} to fix by hand`);
if (check && stale.length + broken.length) process.exit(1);
