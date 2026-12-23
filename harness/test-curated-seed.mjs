#!/usr/bin/env node
// Regression coverage for curated rules, which must not depend on scan recall.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'package-extensions-seed-'));

try {
  const scan = join(dir, 'scan.json');
  const manual = join(dir, 'manual-extensions.json');
  const conflictingManual = join(dir, 'conflicting-manual-extensions.json');
  const invalidManual = join(dir, 'invalid-manual-extensions.json');
  const overrides = join(dir, 'overrides.json');
  const first = join(dir, 'first.json');
  const second = join(dir, 'second.json');
  writeFileSync(
    scan,
    `${JSON.stringify({
      scanned_ok: 2,
      failed: [],
      offenders: [
        {
          package: 'manual-seed-fixture',
          version: '1.0.0',
          hard_phantoms: [
            { package: '@angular/core', from_main: true },
            { package: '@angular/compiler', from_main: true },
            { package: '@angular/platform-browser', from_main: true },
          ],
        },
        {
          package: 'reactcss',
          version: '1.0.0',
          hard_phantoms: [
            { package: 'react', from_main: true },
            { package: '@angular/core', from_main: true },
          ],
        },
      ],
    })}\n`
  );
  writeFileSync(
    manual,
    `${JSON.stringify({ entries: [
      ['manual-seed-fixture@*', {
        dependencies: { '@angular/core': '^20.0.0' },
        optionalDependencies: { '@angular/platform-browser': '^20.0.0' },
        peerDependencies: { '@angular/compiler': '^20.0.0' },
        peerDependenciesMeta: { '@angular/compiler': { optional: false } },
      }],
      ['manual-without-scan@*', { peerDependencies: { '@angular/upgrade': '^20.0.0' } }],
      ['reactcss@*', { peerDependencies: { '@angular/core': '^20.0.0' } }],
    ] })}\n`
  );
  // Not in the scan: object.hasown declares it since 1.1.5.
  writeFileSync(overrides, JSON.stringify({ 'object.hasown': { 'call-bind': 'dependency' } }));
  writeFileSync(conflictingManual, `${JSON.stringify({ entries: [['reactcss@*', { peerDependencies: { react: '*' }, peerDependenciesMeta: { react: { optional: true } } }]] })}\n`);
  writeFileSync(invalidManual, `${JSON.stringify({ entries: [['not a selector', { dependencies: { doesNotMatter: '*' } }]] })}\n`);

  for (const out of [first, second]) {
    build(scan, manual, out, 'inherit');
  }

  const a = readFileSync(first, 'utf8');
  const b = readFileSync(second, 'utf8');
  if (a !== b) throw new Error('two rebuilds from the same scan produced different output');

  // A failed scan is not a fix: the entry stays until a scan finds nothing.
  const has = (extensions) => Boolean(extensions['manual-seed-fixture@*']?.peerDependencies?.['@angular/core']);
  const noManual = join(dir, 'no-manual.json');
  const rescan = join(dir, 'rescan.json');
  const third = join(dir, 'third.json');
  writeFileSync(noManual, JSON.stringify({ entries: [] }));
  build(scan, noManual, third, 'inherit');
  const before = readFileSync(third, 'utf8');
  for (const [failed, kept] of [[[{ package: 'manual-seed-fixture', error: 'timeout' }], true], [[], false]]) {
    const { offenders } = JSON.parse(readFileSync(scan, 'utf8'));
    writeFileSync(rescan, JSON.stringify({ scanned_ok: 1, failed, offenders: offenders.filter((o) => o.package !== 'manual-seed-fixture') }));
    build(rescan, noManual, third, 'inherit');
    const now = JSON.parse(readFileSync(third, 'utf8'));
    if (has(now.packageExtensions) !== kept) throw new Error(`after a ${failed.length ? 'failed' : 'clean'} scan the entry was ${kept ? 'dropped' : 'kept'}`);
    if (kept && JSON.stringify(now.findings) !== JSON.stringify(JSON.parse(before).findings)) throw new Error('a failed scan changed the findings it kept');
  }

  const doc = JSON.parse(a);
  if (doc.packageExtensions['object.hasown@<1.1.5']?.dependencies?.['call-bind'] !== '*') {
    throw new Error('a fixed dependency was dropped for the versions before the fix');
  }
  const manualExtension = doc.packageExtensions['manual-seed-fixture@*'];
  if (manualExtension?.dependencies?.['@angular/core'] !== '^20.0.0' || manualExtension.peerDependencies?.['@angular/core']) {
    throw new Error('manual dependency did not replace the scanner peer');
  }
  if (manualExtension.peerDependencies?.['@angular/compiler'] !== '^20.0.0' || manualExtension.peerDependenciesMeta?.['@angular/compiler']?.optional !== false) {
    throw new Error('manual rule did not replace the scanner range and optional metadata');
  }
  if (manualExtension.optionalDependencies?.['@angular/platform-browser'] !== '^20.0.0' || manualExtension.peerDependencies?.['@angular/platform-browser']) {
    throw new Error('manual optional dependency did not replace the scanner peer');
  }
  const unscanned = doc.packageExtensions['manual-without-scan@*'];
  if (unscanned?.peerDependencies?.['@angular/upgrade'] !== '^20.0.0' || unscanned.peerDependenciesMeta?.['@angular/upgrade']) {
    throw new Error('manual required peer was not emitted without a matching scanner result');
  }
  const reactcss = doc.packageExtensions['reactcss@*'];
  if (reactcss?.peerDependencies?.react !== '*' || reactcss.peerDependenciesMeta?.react) {
    throw new Error('Yarn required peer was weakened by the scanner result');
  }
  if (reactcss.peerDependencies?.['@angular/core'] !== '^20.0.0' || reactcss.peerDependenciesMeta?.['@angular/core']) {
    throw new Error('manual rule could not override a scan-only target on a Yarn selector');
  }

  const yarn = JSON.parse(readFileSync(resolve(ROOT, 'inputs/yarn-extensions.json'), 'utf8'));
  for (const [selector, extension] of yarn.entries) {
    const emitted = doc.packageExtensions[selector];
    if (!emitted) throw new Error(`Yarn seed selector disappeared: ${selector}`);
    for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
      for (const [name, range] of Object.entries(extension[field] ?? {})) {
        if (emitted[field]?.[name] !== range) throw new Error(`Yarn seed changed: ${selector} -> ${field}.${name}`);
      }
    }
    for (const [name, meta] of Object.entries(extension.peerDependenciesMeta ?? {})) {
      if (JSON.stringify(emitted.peerDependenciesMeta?.[name]) !== JSON.stringify(meta)) {
        throw new Error(`Yarn seed metadata changed: ${selector} -> ${name}`);
      }
    }
  }

  expectFailure(
    () => build(scan, conflictingManual, join(dir, 'conflict.json'), 'pipe'),
    'manual extensions weaken the Yarn seed: reactcss@* -> react was made optional'
  );
  expectFailure(() => build(scan, invalidManual, join(dir, 'invalid.json'), 'pipe'), 'invalid selector not a selector');

  writeFileSync(conflictingManual, JSON.stringify({ entries: [['react-color@<=2.19.0', {
    peerDependencies: { react: '*' }, peerDependenciesMeta: { react: { optional: true } },
  }]] }));
  expectFailure(
    () => build(scan, conflictingManual, join(dir, 'unscanned-conflict.json'), 'pipe'),
    'manual extensions weaken the Yarn seed: react-color@<=2.19.0 -> react was made optional'
  );

  const yarnPackages = new Set(yarn.entries.map(([selector]) => selector.slice(0, selector.lastIndexOf('@'))));
  console.log(`curated seed: scanner/manual precedence, Yarn conflict rejection, and ${yarn.entries.length} Yarn entries across ${yarnPackages.size} package names`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

function build(scan, manual, out, stdio) {
  const overrides = join(dir, 'overrides.json');
  return execFileSync(process.execPath, ['harness/build.mjs', '--scan', scan, '--manual', manual, '--overrides', overrides, '--out', out], {
    cwd: ROOT,
    stdio,
  });
}

function expectFailure(fn, expected) {
  try {
    fn();
  } catch (error) {
    const output = `${error.stdout ?? ''}${error.stderr ?? ''}${error.message ?? ''}`;
    if (output.includes(expected)) return;
    throw new Error(`expected ${JSON.stringify(expected)}, got ${output}`);
  }
  throw new Error(`expected build failure containing ${JSON.stringify(expected)}`);
}
