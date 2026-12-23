// Which older versions of a package still need a dependency that its latest release
// declares, or no longer imports.
//
// A scan only reads the latest release, and manifests show when a dependency was
// declared but not when the code began to import it. `postcss-merge-longhand` was missing
// `@csstools/css-tokenizer` in three releases out of 61. So every release is read here, as
// text: nothing from a package runs.

import { gunzipSync } from 'node:zlib';

import semver from 'semver';

import { fromRegistry, packumentUrl } from './registry.mjs';

/** The version ranges in which `pkg` imports `target` and doesn't declare it. */
export async function rangesInNeed(pkg, target) {
  const packument = await fromRegistry(packumentUrl(pkg), (response) => response.json());
  if (!packument) return [];
  const { versions, 'dist-tags': tags } = packument;

  // Prereleases only count when they are what `latest` points at, as for `nitro`.
  const sorted = Object.keys(versions).filter((v) => semver.lte(v, tags.latest)).sort(semver.compare);
  const lastStable = sorted.findLastIndex((v) => !semver.prerelease(v));
  const releases = sorted.filter((v, i) => i > lastStable || !semver.prerelease(v));

  const needs = new Map();
  const queue = [...releases];
  const worker = async () => {
    for (let v; (v = queue.shift()); ) {
      // The scan has read the latest release, and is a better judge than a pattern.
      needs.set(v, v !== tags.latest && !declares(versions[v], target) && (await imports(versions[v].dist.tarball, target)));
    }
  };
  await Promise.all(Array.from({ length: 10 }, worker));
  return rangesWhere(releases, (v) => needs.get(v));
}

/**
 * One range per run of releases that match, between the releases on either side of it.
 *
 * In version order, not by date: a fix that is also released for an older major ends a
 * range of its own.
 *
 * @param releases versions in ascending order, the last of which doesn't match
 */
export function rangesWhere(releases, matches) {
  const ranges = [];
  let start = -1;
  for (const [i, version] of releases.entries()) {
    if (matches(version)) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      ranges.push(`${start > 0 ? `>${releases[start - 1]} ` : ''}<${version}`);
      start = -1;
    }
  }
  return ranges;
}

function declares(manifest, target) {
  return ['dependencies', 'optionalDependencies', 'peerDependencies'].some((field) => manifest[field]?.[target]);
}

async function imports(tarball, target) {
  const pattern = new RegExp(`\\b(?:require\\(|from|import\\(?)\\s*['"\`]${RegExp.escape(target)}(?:/[^'"\`]*)?['"\`]`);
  const tar = await fromRegistry(tarball, async (response) => gunzipSync(await response.arrayBuffer()));
  return tar !== null && scripts(tar).some((source) => pattern.test(source));
}

/** The JavaScript files in a tar archive. */
function* scripts(tar) {
  const field = (at, length) => tar.toString('utf8', at, at + length).split('\0')[0];
  for (let at = 0; tar[at]; ) {
    const size = parseInt(field(at + 124, 12), 8);
    if (/\.[cm]?js$/.test(field(at, 100))) yield tar.toString('utf8', at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
  }
}
