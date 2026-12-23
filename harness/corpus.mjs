#!/usr/bin/env node
// Decide what a run scans: the most-downloaded packages, plus every package that
// has an entry today.
//
//   node harness/corpus.mjs --top 10000 > names.txt
//   nub-phantom scan --from names.txt --json > records/<run>/scan.json
//
// Leaving the ranking says nothing about whether a package was fixed. The ranking
// is a new release of `npm-high-impact` about twice a year, and 1.14.0 dropped 121
// packages with an entry in one night. Scanned again each time, a package keeps its
// entry until a release no longer needs one. A package with an entry for its older
// versions stays on the list, because a later release can need it again.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const ROOT = resolve(dirname(new URL(import.meta.url).pathname), '..');
const top = Number(process.argv[process.argv.indexOf('--top') + 1]);
if (!(top > 0)) {
  console.error('corpus.mjs: --top <n> is required');
  process.exit(2);
}

const meta = await (await fetch('https://registry.npmjs.org/npm-high-impact/latest')).json();
const dir = mkdtempSync(join(tmpdir(), 'ranking-'));
let source;
try {
  execFileSync('sh', ['-c', `curl -sfL ${JSON.stringify(meta.dist.tarball)} | tar xz -C ${JSON.stringify(dir)}`]);
  source = readFileSync(join(dir, 'package/lib/top-download.js'), 'utf8');
} finally {
  rmSync(dir, { recursive: true, force: true });
}

// The names are the file's only quoted strings. Read as text, so nothing from the package runs.
const packages = [...source.matchAll(/'([^']+)'/g)].map((m) => m[1]).slice(0, top);
if (packages.length < top) throw new Error(`npm-high-impact@${meta.version} lists ${packages.length} packages, fewer than ${top}`);

const ranked = new Set(packages);
const { findings, fixed } = JSON.parse(readFileSync(resolve(ROOT, 'package-extensions.json'), 'utf8'));
const kept = [...new Set([...findings, ...fixed].map((f) => f.package))].filter((name) => !ranked.has(name));

const corpus = { ranking: 'npm-high-impact topDownload', source: `npm-high-impact@${meta.version}`, top, kept, packages };
writeFileSync(resolve(ROOT, 'inputs/corpus.json'), `${JSON.stringify(corpus, null, 1)}\n`);
console.log([...packages, ...kept].join('\n'));
console.error(`${packages.length} from ${corpus.source}, ${kept.length} more that have an entry`);
