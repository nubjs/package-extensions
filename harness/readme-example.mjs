// The two entries the README opens with, written from the dataset.
//
// They were written by hand, and twice a quoted package left the dataset and
// stopped every nightly rebuild after it.

import YAML from 'yaml';

/** Group 1 is the generated part; the lines above it are ordinary prose. */
export const EXAMPLE = /```yaml\n# \.yarnrc\.yml[^\n]*\npackageExtensions:\n([^`]*)```/;

const names = (map) => Object.keys(map ?? {});
const isDependency = (ext) => names(ext).join() === 'dependencies' && names(ext.dependencies).length === 1;
const isOptionalPeers = (ext) =>
  names(ext).sort().join() === 'peerDependencies,peerDependenciesMeta' &&
  names(ext.peerDependencies).every((name) => ext.peerDependenciesMeta[name]?.optional === true);

/**
 * One entry with a real dependency and one with optional peers.
 *
 * An entry the README already shows stays for as long as the dataset has it, so
 * the example does not change with the download counts. A replacement is the most
 * downloaded package whose entry is short, leaving out Yarn's own rules and the ones
 * for older versions.
 *
 * @param block the example as the README shows it now, EXAMPLE's group 1
 * @param downloads weekly downloads by package name
 * @returns the new block, or null when no entry has the shape
 */
export function readmeExample(block, { packageExtensions, yarnKeys }, downloads) {
  const shown = YAML.parse(block) ?? {};
  const yarn = new Set(yarnKeys);
  const weekly = (key) => downloads[key.slice(0, key.lastIndexOf('@'))] ?? 0;
  const pick = (fits, isShort) => {
    const keys = names(packageExtensions).filter((key) => key.endsWith('@*') && fits(packageExtensions[key]));
    return (
      keys.find((key) => shown[key]) ??
      keys
        .filter((key) => !yarn.has(key) && isShort(packageExtensions[key]))
        .sort((a, b) => weekly(b) - weekly(a) || (a < b ? -1 : 1))[0]
    );
  };

  const dependency = pick(isDependency, () => true);
  const peers = pick(isOptionalPeers, (ext) => names(ext.peerDependencies).length === 2);
  if (!dependency || !peers) return null;

  // An entry can grow to a dozen peers, so only the ones already shown are listed.
  const { peerDependencies } = packageExtensions[peers];
  const all = names(peerDependencies);
  const kept = all.filter((name) => shown[peers]?.peerDependencies?.[name]);
  const listed = kept.length ? kept : all.slice(0, 2);
  const only = (map) => Object.fromEntries(listed.map((name) => [name, map[name]]));

  return [
    ...render(dependency, packageExtensions[dependency], { 2: 'imported by its code, missing from package.json' }),
    ...render(
      peers,
      { peerDependencies: only(peerDependencies), peerDependenciesMeta: only(packageExtensions[peers].peerDependenciesMeta) },
      {
        ...(listed.length < all.length && { 1: `${listed.length} of its ${all.length} optional peers` }),
        2: 'resolved if the project has it, never auto-installed',
      }
    ),
  ].join('');
}

/** One entry as `dist/yarnrc.yml` writes it. `notes` maps a line number to its comment. */
function render(key, ext, notes) {
  return YAML.stringify({ [key]: ext }, { lineWidth: 0 })
    .trimEnd()
    .split('\n')
    .map((line, i) => `  ${notes[i] ? `${line.padEnd(33)} # ${notes[i]}` : line}\n`);
}
