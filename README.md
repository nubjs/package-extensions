# package-extensions

Undeclared dependencies across the 10,000 most-downloaded packages on npm, published as a `packageExtensions` database that pnpm and Yarn read directly.

[Documentation](https://nubjs.com/docs/install/extensions) · [npm package](https://www.npmjs.com/package/@nubjs/extensions)

A package has an undeclared dependency when its published code imports a package its own manifest never lists. Under npm's flat `node_modules` the import finds a copy something else installed. Under Yarn Plug'n'Play, or pnpm with hoisting off, there is nothing to find and the import throws.

```yaml
# .yarnrc.yml — two entries from dist/yarnrc.yml
packageExtensions:
  "@nrwl/devkit@*":
    dependencies:
      tslib: "*"                    # imported by its code, missing from package.json
  "@formkit/auto-animate@*":
    peerDependencies:               # 2 of its 7 optional peers
      react: "*"                    # resolved if the project has it, never auto-installed
      vue: "*"
    peerDependenciesMeta:
      react:
        optional: true
      vue:
        optional: true
```

**897 package names.** The scan covers 9,976 of the top 10,000, plus every package that already has an entry, and finds 757 with an undeclared dependency across 1,290 edges. The Yarn seed contributes 142 package names, including 134 not found by the scan. Another 6 only have a rule for their older versions.

## Installing

```sh
npm add -D @nubjs/extensions
```

The package is a drop-in replacement for `@yarnpkg/extensions` — same export name, same `Array<[selector, data]>` shape, no dependencies:

```js
import { packageExtensions } from '@nubjs/extensions';
```

Matching that shape is deliberate. pnpm imports `@yarnpkg/extensions` in `createReadPackageHook` and merges it into **every install unless `ignoreCompatibilityDb` is set**, so its 159 rules already apply on any pnpm project. A replacement that dropped one would break installs that work today, which is why every Yarn rule is carried through and a gate fails the build if one is weakened.

Carried through means field for field, not by name. 153 of Yarn's 159 entries are byte-identical here; the other 6 gained a target this scan found for a package Yarn already covers, and none of them changes a range, moves a target between fields, or relaxes a peer Yarn declared as required.

Installing the package does not change what pnpm installs. pnpm bundles Yarn's database rather than resolving it from your `node_modules`, so the import above is for tooling that reads the data — a linter, a doctor command, your own resolver. To change an install, paste the config below.

Raw data, if you would rather read it than install it: [`package-extensions.json`](package-extensions.json) at the repo root carries the rules plus per-entry evidence, the review queue, and what was dropped and why.

## Pasting it into a project

The setting has a different home in each package manager, so the same data ships three ways. Copy the block from the matching file and merge it into your own config, then re-run the install — pnpm records a `packageExtensionsChecksum` in the lockfile, and Yarn applies extensions at resolution time.

| Package manager | File to merge into | Source |
| --- | --- | --- |
| Yarn Berry (2+) | `.yarnrc.yml` | [`dist/yarnrc.yml`](dist/yarnrc.yml) |
| pnpm 10 and 11 | `pnpm-workspace.yaml` | [`dist/pnpm-workspace.yaml`](dist/pnpm-workspace.yaml) |
| pnpm 9 and earlier | the `pnpm` block of `package.json` | [`dist/pnpm-package.json`](dist/pnpm-package.json) |

The two pnpm homes overlap on exactly one major, measured against 9.15.9, 10.34.5 and 11.25.0 by extending a package with a dependency it does not have and checking whether the lockfile picked it up:

| | `package.json` | `pnpm-workspace.yaml` |
| --- | --- | --- |
| pnpm 9 | applied | ignored |
| pnpm 10 | applied | applied |
| pnpm 11 | ignored, warns | applied |

Prefer the workspace file on any pnpm 10 or newer. Version 11 dropped the `package.json` home and says so on stderr rather than failing:

```
[WARN] The "pnpm" field in package.json is no longer read by pnpm. The following
keys were ignored: "pnpm.packageExtensions".
```

Both package managers merge an extension *under* the real manifest, so an entry for a package that has since declared the dependency itself loses to the manifest. A stale entry is a no-op in pnpm and a `YN0069` warning in Yarn, never an error.

The Yarn file also carries a `logFilters` block, which is load-bearing at this size. Yarn reports `YN0068` for every entry whose package is absent from your tree, twice per entry:

| Install of a two-dependency project | Log lines | `YN0068` |
| --- | --- | --- |
| dataset pasted as-is | 2,957 | 2,943 |
| with the `logFilters` block | 14 | 0 |

The extensions still apply either way. `YN0069` is deliberately left on, because that one reports an entry a package has since made redundant, which is actionable and is how an entry gets retired. pnpm needs no filter; it is silent about an extension that matches nothing.

Bun has no `packageExtensions` setting. Its source carries no reference to one, or to Yarn's database, as of August 2026. npm has none either and needs none — its flat layout is what makes these imports resolve in the first place.

### What it fixes, end to end

Measured in September 2026 by installing `@nrwl/devkit` 19.8.4 under Yarn PnP, with nothing changed but `dist/yarnrc.yml` from that run:

```
# without the dataset
Error: @nrwl/devkit tried to access tslib, but it isn't declared in its
dependencies; this makes the require call ambiguous and unsound.

# with it
loaded ok, exports: 69
```

The same package in a pnpm workspace member with `hoist: false` behaved the same way. That case exercised both halves of the dataset at once: `tslib` resolved through a reviewed `dependencies` entry, and `nx` through an optional peer the consumer supplied.

## The four classes

Each finding is classed by where the import sits. The class decides which manifest field the entry uses, and both are recorded per entry in [`package-extensions.json`](package-extensions.json).

| Class | Count | Shape | Field |
| --- | --- | --- | --- |
| `types` | 608 | Only a `.d.ts` references it. No runtime edge at all. | optional peer |
| `guarded` | 333 | Every occurrence sits inside a try/catch or a conditional branch. | optional peer |
| `runtime` | 203 | The main entry graph imports it, unguarded. | optional peer, or `dependencies` once reviewed |
| `adapter` | 146 | A non-`.` exports subpath imports a backend the consumer chose. | optional peer |

Two of these are easy to misread. A `types` finding breaks a type-check and nothing else, so it is never treated as a missing runtime dependency — it is also the largest class, and folding it into `runtime` would have put 608 declaration-file imports into the review queue. A `guarded` import misleads in the other direction: the package survives absence by design, but under a strict layout the guard swallows a resolution error that fires even when the consumer *has* the package, so the feature silently stays off.

## Why the field differs, measured

An optional peer installs nothing. It tells the resolver a package may reach for a name, which fixes a phantom exactly when the consumer already has that package, and does nothing otherwise.

That is not a design preference. It was measured against Yarn 4.18.0 in PnP mode and pnpm 11.25.0 with `hoist: false`, on a fixture whose manifest declares nothing and whose entry point requires `is-odd`, with the consumer **not** declaring `is-odd`. The full matrix and the mechanisms are in [`docs/resolution-behavior.md`](docs/resolution-behavior.md).

| Extension | Yarn PnP | pnpm |
| --- | --- | --- |
| none | fail | fail |
| optional peer | **fail** | **fail** |
| `dependencies` | pass | pass |

Yarn names the reason exactly:

```
Error: phantom-fixture tried to access is-odd (a peer dependency) but it isn't
provided by your application; this makes the require call ambiguous and unsound.
```

So the two fields fix different problems, and using either one everywhere gets a large part of the dataset wrong. A package that forgot a dependency needs a real `dependencies` entry, because nobody else is going to install `tslib` for `@nrwl/devkit`. A backend the consumer picked needs an optional peer, because emitting `dependencies` for `@formkit/auto-animate` would install React, Vue, Preact, Solid and Angular into a project that uses one of them.

Both peer fields are always written together. Marking a peer optional needs a peer to mark, and on a target the package never declared, `peerDependenciesMeta` alone has nothing to apply to.

### Why `dependencies` is reviewed rather than generated

Which of the two a finding needs is not decidable from the finding. Generating `dependencies` for the whole `runtime` class was tried, and the output contained entries that would do real damage:

| Offender and target | What it actually is |
| --- | --- |
| `es-abstract` → `for-each` | a genuinely forgotten dependency |
| `unzipper` → `@aws-sdk/client-s3` | an optional integration nobody asked for |
| `requirejs` → `lang` | not a package at all |

The last one is the sharpest. RequireJS's published bundle calls `define('lang', …)` and requires the id back, so the specifier is indistinguishable from a package reference — and an unrelated package named `lang` really is published, so even a registry check passes it. Installing it would put a stranger's code into every consumer's tree.

So every finding ships as an optional peer, which is inert when the consumer lacks the target but never wrong. A `dependencies` entry comes only from [`harness/overrides.json`](harness/overrides.json), where each one records the evidence behind it. The 90 findings the policy would otherwise promote are listed under `candidates`, which is the review queue. Read one with the source in front of you:

```sh
node harness/inspect.mjs @firebase/database @firebase/app
node harness/inspect.mjs --queue 20
```

### How an entry earns a dependency

Reading source produces a claim. [`harness/probe.mjs`](harness/probe.mjs) turns it into a reproduction: it installs the offending package *alone* under Yarn Plug'n'Play with `pnpFallbackMode: none`, imports every entry point, and reads the resolver's own verdict.

```
@nrwl/devkit tried to access tslib, but it isn't declared in its
dependencies; this makes the require call ambiguous and unsound.
```

Yarn names both sides, so the result is a measurement rather than a judgement. It also refutes: a specifier that only looks like a package never throws, which is how the `requirejs` class rules itself out. Confirmed findings are promoted automatically and the run is committed, so the evidence is the error string the resolver produced.

Two error forms come back and they mean opposite things. The one above is an undeclared import. The other — `tried to access X (a peer dependency) but it isn't provided by your application` — is a peer the package *did* declare, behaving correctly under a fixture that deliberately provides nothing, and it is counted separately.

### The framework floor

A confirmed throw proves the import is real. It says nothing about who should supply the target, and treating it as though it did is how `react-csv@*` shipped `dependencies: {react: "*"}` for one build.

That entry was right about the import — react-csv requires react with only a devDependency declared, and the probe reproduced the failure. As a fix it was worse than the bug: a private React inside a component library gives the consumer two copies of the hook dispatcher and the context registry, so hooks throw and providers miss their consumers, at runtime instead of at resolve time.

Targets a second copy of *breaks* can therefore never become a dependency, by any route — not a reviewed override, not a confirmed probe. Frameworks, plugin hosts that compare identity across the plugin boundary, and `graphql` are on that list; a gate refuses the build if one appears. Nor is a confirmed finding promoted when its entry would install a second version of the target; it waits in the review queue. The list is narrower than the set of targets a project supplies for itself: `@babel/runtime` is stateless helpers, so a duplicate is merely wasteful, which is why Yarn's own database ships it as a dependency for thirty-odd Gatsby packages.

Host-provided names are refused for a different reason. VS Code injects `require('vscode')` at runtime, and npm has a deprecated package squatting the name, so the registry check and the probe both pass it while no install can ever satisfy it.

### Version ranges

A rule the scan finds today carries an unbounded `@*` range. The scan measures one version — whatever `latest` was that day — so a narrower range would assert something about versions nobody looked at. Yarn additionally rejects a key with no range at all. Both package managers accept `@*` without complaint, and Yarn's own entries keep the tighter ranges they were published with.

When a release fixes the package, a `dependencies` rule stays for the older versions that need it:

```yaml
"echarts-for-react@>2.0.16 <3.1.0":
  dependencies:
    tslib: "*"
```

The range starts after the last release without the import and ends at the one that declares it or drops it. Both ends come from reading the published files of every release. A fix that is also released for an older major gets a range of its own.

These rules never leave the dataset. Many projects stay on an older version long after the fix, and a rule nobody needs costs one line. An optional peer isn't kept, because it installs nothing.

pnpm doesn't match a range with a prerelease, and that includes `@*`. When many projects install one, it gets a [curated entry](#curated-extensions) with a range that names it, such as `@whiskeysockets/baileys@>=7.0.0-rc <7.0.0`.

## Agreement with Yarn's database

Yarn's is the only comparable artifact, so it is the closest thing to ground truth available. Counting shared entries is the wrong way to read it: most Yarn entries are bounded *above* by the release that fixed them, so a scan of current versions should miss them, and missing them is the two databases agreeing.

Placing all 159 entries of `@yarnpkg/extensions@2.0.7` against this scan:

| Bucket | Count | Meaning |
| --- | --- | --- |
| out of corpus | 105 | not in the top 10,000 |
| already fixed | 43 | the range excludes the current version, or the package now declares it |
| **applicable** | **10** | the rule still applies to what was scanned |
| optionality-only | 1 | marks an already-declared peer optional, so nothing is undeclared |

Of the 10 applicable entries the detector fully matched 6, partially matched 0, and missed 4, or **3 of 9 edges**. That gap is the honest headline, and [`docs/yarn-agreement.json`](docs/yarn-agreement.json) records every miss.

A further 6 edges sit outside that denominator, because the published source never names the target at all. Yarn's rules are hand-written and outlive the code that justified them: it carries `notistack@^3.0.0 → csstype`, and notistack 3.0.2 ships eleven files with zero `csstype` references. There is nothing there for a detector to find, so charging it for silence would measure the wrong thing. Another 4 edges *are* charged, and are the dynamic-specifier case below — the reference is real, only the name is computed.

How Yarn's list was built, and what that implies about the gap, is in [`docs/yarn-provenance.md`](docs/yarn-provenance.md). The short version: every entry traces to somebody's install breaking, so its coverage follows attention where a scan's follows a ranking.

A miss is a statement about the detector, not about the dataset. Every Yarn rule is carried verbatim and gated, so a rule the scan failed to rediscover still ships: `postcss-syntax@*` carries all five of its `postcss-*` targets in this dataset right now, having been copied rather than derived. What the gap measures is how much of Yarn's hand-curated work the scan reproduces on its own.

The causes are known static-analysis limits rather than noise:

- **Dynamic specifiers.** `eslint-module-utils` loads its resolvers as `` tryRequire(`eslint-import-resolver-${name}`) ``, and `postcss-syntax` loads syntaxes the same way. Only a string literal is recorded, so an interpolated name is invisible. This one stays unsolved on purpose: the static prefix is all that survives, and enumerating the registry for packages matching `postcss-` would admit thousands of unrelated names. Over-inclusion breaks installs, so curation is the only sound answer — which is what Yarn did, and what this dataset inherits by carrying those entries.
- **Legacy deep-path entry points — fixed, and then withheld.** `redux-persist` has no `exports` map, and `lib/index.js` never references `lib/integration/react.js`, so the walk from `main` never reached the `require("react")` that consumers hit by importing `redux-persist/integration/react`. The detector now seeds every published file when a package ships no `exports` map, which found that case and many others. Those 271 are recorded under `withheldDeepPath` and **not emitted**, because the same seeding parses published source: a package built with a tsconfig `baseUrl` imports its own modules by bare-looking specifiers, so `pusher-js` appears to need `core` and `isomorphic`, which are directories inside it. Telling those apart needs the offender's own file list, which belongs in the detector rather than here.
- **Type-only erasure.** Imports that erase before runtime are dropped by design, which is right for a runtime question and wrong for a type-check.

Regenerate the comparison with `node harness/compare-yarn.mjs --scan records/<run>/scan.json`.

## What counts as undeclared

A bare import in the package's **published, reachable** code that no field of its manifest covers. Reachable means the module graph walked from `exports`, `main` and `bin`, so a `devDependencies` import in a test file nobody publishes a path to is never counted.

Not counted, because each one resolves or is already declared:

- Node builtins, and any `node:` specifier.
- A self-reference, a `#imports` subpath, or a bundled dependency.
- Anything in `dependencies`, `optionalDependencies` or `peerDependencies`, including a peer already marked optional.
- Type-only imports, which erase before runtime.
- A name referenced only from the type surface whose DefinitelyTyped package the manifest already declares. `@turf/destination` declares `@types/geojson` and writes `import("geojson").Position`; TypeScript resolves that through the `@types` fallback, so nothing is missing and no install would help.
- URLs, framework virtuals such as `$app/env`, and other runtimes' internals.

The detector is [`nub-phantom`](https://github.com/nubjs/nub/tree/main/crates/nub-phantom), which parses each published tarball with the same oxc parser Nub transpiles with. Filtering matters more than finding: across the corpus a naive "is this specifier declared?" scan flags 2,450 edges where 1,159 are real, and the difference is 812 declared optional peers and 479 guarded loads.

**Every target is checked against the registry before it is emitted.** The detector reads specifiers out of source, so a typo, an unpublished name and a private-registry package all reach it looking like real dependencies. An extension naming a package that does not exist fails a Yarn install outright, which makes this the one gate whose failure is user-visible breakage. It also catches the largest single source of noise: N-API loaders probe for platform packages such as `@napi-rs/canvas-openharmony-arm` that were never published for that platform.

## Regenerating

```sh
npm install

# Scan the corpus. Needs a nub-phantom build from nubjs/nub.
node harness/corpus.mjs --top 10000 > names.txt
nub-phantom scan --from names.txt --concurrency 8 --json > records/<run>/scan.json

node harness/build.mjs --scan records/<run>/scan.json   # -> package-extensions.json
node harness/emit.mjs                                    # -> dist/
node harness/pack.mjs                                    # -> npm/
node harness/verify.mjs                                  # gate
node harness/sync-readme.mjs                             # -> this file's example and numbers
```

The workflow in [`.github/workflows/rebuild.yml`](.github/workflows/rebuild.yml) runs all of it against a pinned `nubjs/nub` commit, on a daily schedule and on demand. Every published dataset records which scan produced it, so the date on an entry is the one to trust rather than the cadence. Each run keeps its raw detector output and a `meta.json` naming that commit under `records/`, so a published entry traces back to the scan that produced it. Records older than thirty days are pruned.

## Curated extensions

The fixed [`inputs/yarn-extensions.json`](inputs/yarn-extensions.json) seed carries all 159 entries across 142 package names from `@yarnpkg/extensions` 2.0.7. It covers dynamic and historical cases the static phantom detector cannot infer, while preserving every published range, field, optional marker, and required peer.

Manually reviewed additions belong in [`inputs/manual-extensions.json`](inputs/manual-extensions.json). Each entry is a `[selector, extension]` pair using the same shape as Yarn's database. A pull request can add one without a matching scan result; the rebuild merges it after scan output and the Yarn seed. Run the focused regression check with `node harness/test-curated-seed.mjs`.

Re-scanning is what keeps the dataset from rotting, and it moves in both directions:

- **Entries disappear** when a package fixes its manifest, not when it leaves the top 10,000. A `dependencies` rule stays [for the older versions](#version-ranges). Between 5.4.0 and 5.9.1 `@hookform/resolvers` declared twenty-two optional peers, so it appears in an earlier scan with fifteen entries and is absent from this one entirely.
- **Entries appear** when a new version introduces an import it does not declare.

### The gate

A generated dataset is worth trusting or it is not, and `verify.mjs` is where that gets decided. Every check either compares generator output against a real consumer parser or refuses a document that is structurally fine and empty, because a well-formed file that says nothing is the failure a shape test passes forever. One check exists purely for the compatibility promise, and it compares effect rather than presence: every Yarn range, every field a target sits in, and every optional marker must survive into the output unchanged. Checking the names alone was not enough — it passed a build that had quietly turned Yarn's required `react` peer on `reactcss` into an optional one.

## Limits

- **One version per package.** The scan reads whatever `latest` resolved to, so a package that fixed its manifest yesterday still appears until the next run.
- **Guards are lexical.** An import inside a function body a consumer only calls on demand is classed `runtime`, because the classifier reads syntax rather than control flow. It errs toward calling a load unconditional.
- **A dynamic specifier is invisible.** Only a string literal is recorded, so `require(name)` and a template literal are missed. The list undercounts.
- **An AMD module id is indistinguishable from a package.** A bundle that calls `define('name', …)` and requires the id back produces a finding for a package it never meant. Those stay optional peers, where they are inert.
- **Default settings hide most of this.** Yarn's `enableTopLevelFallback` lets the root project's own dependencies satisfy any package's phantom import, and pnpm hoists into `node_modules/.pnpm/node_modules` unless told not to. The entries here matter under `pnpFallbackMode: none`, under pnpm with `hoist: false`, in a pnpm workspace member, and under any resolver that canonicalizes paths into a shared store.
- **The corpus stops at 10,000 packages.** A dependency of a scanned package is not itself scanned unless it also ranks, so a phantom one level down is missed. The install probe sees some of these anyway, because importing a package loads its whole graph: `@swaggerexpert/json-pointer` requires `@swagger-api/apidom-core` while declaring only `apg-lite`, and it surfaced solely because a scanned package pulls it in. Those are recorded under `byOtherIssuers` in [`docs/probe-results.json`](docs/probe-results.json) and do not become entries, since nothing has run them through the classifier.
- **A whole tier is withheld.** Node's legacy resolution lets a consumer import any published file by path, and seeding those files finds real entry points — `redux-persist/lib/integration/react` is why the pass exists. It also finds template payloads a generator copies out, browser bundles served over HTTP, and specifiers only a bundler resolves. Those 271 edges are recorded under `withheldDeepPath` and emitted nowhere; [`docs/deep-path-tier.md`](docs/deep-path-tier.md) walks the seven classes and shows why a filename rule does not separate them.
- **Nothing here is a bug report.** An undeclared dependency that resolves under a flat layout is not a defect in the package, and most of these entries describe code that works correctly everywhere its author tested it. Where an entry belongs upstream, the fix is a pull request to that package.

## Related

[Yarn's database](https://github.com/yarnpkg/berry/blob/master/packages/yarnpkg-extensions/sources/index.ts) ships inside Yarn, is applied by pnpm on every install, and carries 159 hand-curated entries, each pinned to the version range a merged upstream pull request later fixed. It is the model for this one and covers a different set: those entries are mostly historical, bounded above by the release that fixed them, while a generated scan finds what is broken in the current release. Every one of them is included here.

Nub ships a snapshot of this data in each release and applies it on every install unless `ignoreCompatibilityDb` is set. The database is published separately because the finding is about the ecosystem rather than about any one package manager.
