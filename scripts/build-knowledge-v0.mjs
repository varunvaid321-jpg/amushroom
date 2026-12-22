#!/usr/bin/env node
// Build knowledge/v0.json + knowledge/quarantine/prose-v0.json from a PINNED guide commit (ID-PLATFORM A1, Doof DOOF-2033).
// Deterministic: same GUIDE_SHA → byte-identical output (no timestamps, sorted keys and rows).
// No implicit downloads: uses the guide repo's own installed jiti; fails if it is missing.
// Usage: GUIDE_SHA=<40-hex> [GUIDE_REPO=/path/to/orangutany-seo] node scripts/build-knowledge-v0.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = process.env.GUIDE_REPO || '/Users/varunvaid/orangutany-seo';
const SHA = process.env.GUIDE_SHA || '';
if (!/^[0-9a-f]{40}$/.test(SHA)) { console.error('GUIDE_SHA must be a full 40-hex commit'); process.exit(2); }
const jitiPkg = join(REPO, 'node_modules', 'jiti', 'package.json');
if (!existsSync(jitiPkg)) { console.error('missing ' + jitiPkg + ' (no implicit download; install the guide deps first)'); process.exit(2); }

// Export only the pinned files: never the working tree.
const tmp = mkdtempSync(join(tmpdir(), 'kv0-src-'));
execFileSync('sh', ['-c', `git -C "${REPO}" archive ${SHA} data/species lib/types.ts | tar -x -C "${tmp}"`]);
const { createJiti } = createRequire(jitiPkg)('jiti');
const jiti = createJiti(join(tmp, 'build.js'), { alias: { '@': tmp }, fsCache: false, moduleCache: false });
const { allSpecies } = await jiti.import(join(tmp, 'data/species/index.ts'));
rmSync(tmp, { recursive: true, force: true });

const aliasFile = JSON.parse(readFileSync(join(ROOT, 'knowledge/aliases.json'), 'utf8'));          // candidate name → taxon id or external key
const aliases = Object.fromEntries(Object.entries(aliasFile.aliases).map(([n, a]) => [n, a.target]));
const external = JSON.parse(readFileSync(join(ROOT, 'knowledge/external-hazards.json'), 'utf8')).taxa; // candidate hazards for taxa not in the guide

// Hazard only, internal. 'not_flagged_internal' = the guide does not list it as toxic/deadly. It is NOT verified low risk and never shown as such.
// Guide-flagged deadly/toxic are kept; everything else is 'unknown' (unreviewed), never low risk. guideFlag keeps the raw internal fact.
const hazardOf = (e) => (e === 'deadly' ? 'deadly' : e === 'toxic' ? 'toxic' : 'unknown');
const guideFlag = (e) => (e === 'deadly' || e === 'toxic' ? e : 'not_flagged');
const rank = { deadly: 3, toxic: 2, unknown: 1 };
const worst = (a, b) => (rank[a] >= rank[b] ? a : b);
const bySlug = new Map(allSpecies.map((s) => [s.slug, s]));
const sortBy = (k) => (x, y) => (x[k] < y[k] ? -1 : x[k] > y[k] ? 1 : 0);

const taxa = allSpecies.map((s) => ({
  id: s.slug, rank: 'species', group: 'fungi', scientificName: s.scientificName, commonName: s.commonName,
  ids: { gbif: s.gbifKey || null }, hazard: hazardOf(s.edibility), guideFlag: guideFlag(s.edibility), hazardSource: 'guide_hazard_flag@' + SHA.slice(0, 12),
  hazardReview: { status: 'unreviewed' },
  ext: { fungi: { genus: s.taxonomy?.genus ?? null, family: s.taxonomy?.family ?? null } },
})).sort(sortBy('id'));

const photos = allSpecies.flatMap((s) => (s.images || []).map((im) => ({
  id: s.slug + '/' + im.filename, taxon: s.slug,
  url: 'https://guide.orangutany.com/images/species/' + s.slug + '/' + im.filename,
  published: 'guide',
  author: im.author || null, sourceUrl: im.sourceUrl || null,
  license: { name: im.license || null, url: im.licenseUrl || null, version: (String(im.license || '').match(/\d+(\.\d+)?/) || [null])[0] },
  rights: { display: 'unverified', evaluation: 'unverified', training: 'not_granted', evidence: { display: null, evaluation: null, training: null } },
  identity: { status: 'unverified', evidence: null },
  view: { tag: im.view || null, status: im.view ? 'tagged_not_independently_verified' : 'none' },
}))).sort(sortBy('id'));

const pairs = []; const prose = [];
for (const s of allSpecies) for (const [j, la] of (s.lookAlikes || []).entries()) {
  const id = s.slug + '#' + j;
  let target;
  // A guide slug resolves only when the look-alike name contains the taxon's full scientific or common name; otherwise it stays a candidate.
  const corroborates = (slug) => { const x = bySlug.get(slug), n = String(la.name).toLowerCase();
    return n.includes(String(x.scientificName).toLowerCase()) || n.includes(String(x.commonName).toLowerCase()); };
  if (la.slug && bySlug.has(la.slug) && corroborates(la.slug)) target = { status: 'resolved', taxon: la.slug, via: 'guide_slug', name: la.name };
  else if (la.slug && bySlug.has(la.slug)) target = { status: 'candidate', taxon: la.slug, via: 'guide_slug_uncorroborated', review: 'proposed', name: la.name };
  // Alias matches are CANDIDATES (proposed, unreviewed), never 'resolved'.
  else if (aliases[la.name] && bySlug.has(aliases[la.name])) target = { status: 'candidate', taxon: aliases[la.name], via: 'proposed_alias', review: 'proposed', name: la.name };
  else if (aliases[la.name] && external[aliases[la.name]]) target = { status: 'candidate_external', external: aliases[la.name], via: 'proposed_alias', review: 'proposed', name: la.name };
  else target = { status: 'unresolved', name: la.name };
  // Candidates are at least 'unknown' (a candidate hazard can raise danger, never lower it below unknown).
  const hb = target.status === 'resolved' ? hazardOf(bySlug.get(target.taxon).edibility)
    : target.status === 'candidate' ? worst(hazardOf(bySlug.get(target.taxon).edibility), 'unknown')
    : target.status === 'candidate_external' ? worst(external[target.external].hazard, 'unknown') : 'unknown';
  pairs.push({
    id, a: s.slug, target, danger: worst(hazardOf(s.edibility), hb),
    // Unknown is never safe: any pair with an unresolved or unknown side keeps the general warning on.
    generalWarningRequired: true, prose: { status: 'quarantined', ref: id },
  });
  prose.push({ ref: id, text: la.distinction, reviewed: false,
    eatingWordsFlag: /\b(edible|edibles|inedible|good to eat|choice|delicious|safe to eat|eaten|eat)\b/i.test(la.distinction) });
}
pairs.sort(sortBy('id')); prose.sort(sortBy('ref'));

const source = { repo: 'orangutany-seo', sha: SHA, files: ['data/species', 'lib/types.ts'] };
const doc = { schema: 'orangutany.knowledge', version: '0.4.0', source, consumers: [], taxa, photos, pairs };
mkdirSync(join(ROOT, 'knowledge/quarantine'), { recursive: true });
writeFileSync(join(ROOT, 'knowledge/v0.json'), JSON.stringify(doc, null, 1) + '\n');
writeFileSync(join(ROOT, 'knowledge/quarantine/prose-v0.json'),
  JSON.stringify({ schema: 'orangutany.knowledge.prose', note: 'UNREVIEWED legacy guide prose. Never consumed by the app.', source, rows: prose }, null, 1) + '\n');
const c = (a, f) => a.filter(f).length;
console.log(JSON.stringify({ sha: SHA, taxa: taxa.length, photos: photos.length, pairs: pairs.length,
  resolved: c(pairs, (p) => p.target.status === 'resolved'), candidate: c(pairs, (p) => p.target.status === 'candidate'),
  candidateExternal: c(pairs, (p) => p.target.status === 'candidate_external'),
  unresolved: c(pairs, (p) => p.target.status === 'unresolved'), deadlyPairs: c(pairs, (p) => p.danger === 'deadly'),
  unknownPairs: c(pairs, (p) => p.danger === 'unknown'), proseEatingFlag: c(prose, (r) => r.eatingWordsFlag) }));
