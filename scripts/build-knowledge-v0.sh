#!/bin/bash
# Build knowledge/v0.json (ID-PLATFORM step A1) from the guide's species data.
# Taxon / photo / hazard-pair records only. No edibility verdicts, no user data, no locations.
# Usage: ./scripts/build-knowledge-v0.sh   then   node scripts/validate-knowledge.mjs
set -e
GUIDE_DIR="${GUIDE_DIR:-/Users/varunvaid/orangutany-seo}"
OUT="$(cd "$(dirname "$0")/.." && pwd)/knowledge/v0.json"
cd "$GUIDE_DIR"
OUT="$OUT" npx tsx -e "
import { allSpecies } from './data/species';
import { writeFileSync } from 'fs';
const GUIDE = 'https://guide.orangutany.com';
// Hazard only. 'edible', 'edible-with-caution' and 'inedible' all map to not_flagged:
// the knowledge base never stores or conveys edibility (Doof DOOF-2004).
const hazardOf = (e: string) => e === 'deadly' ? 'deadly' : e === 'toxic' ? 'toxic' : 'not_flagged';
const bySlug = new Map(allSpecies.map(s => [s.slug, s]));
const taxa = allSpecies.map(s => ({
  id: s.slug,
  rank: 'species',
  group: 'fungi',
  scientificName: s.scientificName,
  commonName: s.commonName,
  ids: { gbif: s.gbifKey || null },
  hazard: hazardOf(s.edibility),
  ext: { fungi: { genus: s.taxonomy?.genus ?? null, family: s.taxonomy?.family ?? null } },
}));
const photos = allSpecies.flatMap(s => (s.images || []).map((im, i) => ({
  id: s.slug + '/' + im.filename,
  taxon: s.slug,
  url: GUIDE + '/images/species/' + s.slug + '/' + im.filename,
  author: im.author || null,
  license: im.license || null,
  licenseUrl: im.licenseUrl || null,
  sourceUrl: im.sourceUrl || null,
  view: im.view || null,
  rights: { display: 'guide_published', evaluation: 'unreviewed', training: 'not_granted' },
  verification: im.view ? 'person_checked_view' : 'guide_published',
})));
const pairs = [];
for (const s of allSpecies) for (const la of (s.lookAlikes || [])) {
  const b = la.slug && bySlug.has(la.slug) ? la.slug : null;
  const hz = [hazardOf(s.edibility), b ? hazardOf(bySlug.get(b)!.edibility) : 'unknown'];
  pairs.push({
    a: s.slug,
    b,
    bName: b ? null : la.name,
    danger: hz.includes('deadly') ? 'deadly' : hz.includes('toxic') ? 'toxic' : hz.includes('unknown') ? 'unknown' : 'not_flagged',
    keyDifferences: [la.distinction],
    noneAloneIsProof: true,
    status: 'unreviewed',
  });
}
const doc = { schema: 'orangutany.knowledge', version: '0.1.0', builtFrom: 'guide data/species', taxa, photos, pairs };
writeFileSync(process.env.OUT!, JSON.stringify(doc, null, 1) + '\n');
console.log('taxa', taxa.length, 'photos', photos.length, 'pairs', pairs.length);
"
