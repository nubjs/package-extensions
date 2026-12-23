// The derived numbers the README states in prose, in one place, for
// `sync-readme.mjs` to write and to check.

/**
 * @param doc package-extensions.json
 * @param agreement docs/yarn-agreement.json
 * @param yarn inputs/yarn-extensions.json
 * @returns {{label: string, pattern: RegExp, expected: number}[]}
 */
export function readmeFigures(doc, agreement, yarn) {
  const t = doc.totals;
  const { buckets, agreement: matched } = agreement;
  const [edgesHit, edges] = matched.edgeAgreement.split('/').map(Number);
  const unchanged = yarn.entries.filter(([key, ext]) => canonical(doc.packageExtensions[key]) === canonical(ext)).length;
  return [
    { label: 'headline package names', pattern: /\*\*([\d,]+) package names\.\*\*/, expected: t.packages },
    { label: 'packages scanned', pattern: /The scan covers ([\d,]+) of the top 10,000/, expected: doc.corpus.scannedOk },
    { label: 'scan-contributed packages', pattern: /finds ([\d,]+) with an undeclared dependency/, expected: doc.sources.scan.packages },
    { label: 'total edges', pattern: /undeclared dependency across ([\d,]+) edges/, expected: t.entries },
    { label: 'Yarn package names', pattern: /Yarn seed contributes ([\d,]+) package names/, expected: doc.sources.yarn.packages },
    { label: 'Yarn package names outside scan', pattern: /including ([\d,]+) not found by the scan/, expected: doc.sources.yarn.packagesOutsideScan },
    { label: 'older versions only', pattern: /Another ([\d,]+) only have a rule for their older versions/, expected: doc.sources.fixed.packagesOutsideScan },
    { label: 'Yarn entries unchanged', pattern: /([\d,]+) of Yarn's 159 entries are byte-identical/, expected: unchanged },
    { label: 'Yarn entries extended', pattern: /the other ([\d,]+) gained a target/, expected: yarn.entries.length - unchanged },
    ...Object.entries(t.byClass)
      .filter(([, count]) => count > 0)
      .map(([cls, count]) => ({
        label: `class ${cls}`,
        pattern: new RegExp(`\\| \`${cls}\` \\| ([\\d,]+) \\|`),
        expected: count,
      })),
    { label: 'declaration-file imports', pattern: /would have put ([\d,]+) declaration-file imports/, expected: t.byClass.types },
    { label: 'review queue', pattern: /The ([\d,]+) findings the policy would otherwise promote/, expected: t.candidatesForReview },
    { label: 'withheld edges', pattern: /Those ([\d,]+) are recorded under `withheldDeepPath`/, expected: t.withheldDeepPath },
    { label: 'withheld edges, in the limits', pattern: /Those ([\d,]+) edges are recorded under `withheldDeepPath`/, expected: t.withheldDeepPath },
    { label: 'Yarn entries out of corpus', pattern: /\| out of corpus \| ([\d,]+) \|/, expected: buckets.outOfCorpus },
    { label: 'Yarn entries already fixed', pattern: /\| already fixed \| ([\d,]+) \|/, expected: buckets.fixed },
    { label: 'Yarn entries applicable', pattern: /\| \*\*applicable\*\* \| \*\*([\d,]+)\*\* \|/, expected: buckets.applicable },
    { label: 'Yarn entries optionality-only', pattern: /\| optionality-only \| ([\d,]+) \|/, expected: buckets.optionality },
    { label: 'applicable entries', pattern: /Of the ([\d,]+) applicable entries/, expected: buckets.applicable },
    { label: 'entries fully matched', pattern: /fully matched ([\d,]+),/, expected: matched.entriesFullyMatched },
    { label: 'entries partially matched', pattern: /partially matched ([\d,]+),/, expected: matched.entriesPartiallyMatched },
    { label: 'entries missed', pattern: /and missed ([\d,]+), or/, expected: matched.entriesMissed },
    { label: 'Yarn edges matched', pattern: /\*\*([\d,]+) of [\d,]+ edges\*\*/, expected: edgesHit },
    { label: 'Yarn edges applicable', pattern: /\*\*[\d,]+ of ([\d,]+) edges\*\*/, expected: edges },
    { label: 'Yarn edges never referenced', pattern: /A further ([\d,]+) edges sit outside/, expected: matched.edgesNotReferenced },
    { label: 'Yarn edges behind a dynamic specifier', pattern: /Another ([\d,]+) edges \*are\* charged/, expected: matched.edgesDynamicSpecifier },
  ];
}

/**
 * Format `n` the way `sample` is written, so a rewrite does not silently
 * restyle the prose around it — the README uses `1,190` in one sentence and
 * `812` in another, and both are deliberate.
 */
export function likeSample(n, sample) {
  return sample.includes(',') || n >= 1000 ? n.toLocaleString('en-US') : String(n);
}

function canonical(value) {
  return JSON.stringify(value, (_, v) => (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort()) : v));
}
