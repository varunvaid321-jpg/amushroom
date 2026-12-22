// Negative tests (Doof DOOF-2033 / DOOF-2102): the validator must reject unsafe, invented or incomplete knowledge. Usage: node scripts/test-knowledge.mjs
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
const V = new URL('./validate-knowledge.mjs', import.meta.url).pathname;
const read = (f) => JSON.parse(readFileSync(new URL('../knowledge/' + f, import.meta.url), 'utf8'));
const base = read('v0.json'), baseAl = read('aliases.json'), baseEx = read('external-hazards.json');
const dir = mkdtempSync(tmpdir() + '/kv0-');
const J = (o) => JSON.parse(JSON.stringify(o));
// make() returns [doc, aliases?, external?]; scan=true also runs the repo app-consumer scan.
const run = ([doc, al = baseAl, ex = baseEx], scan = false) => {
  writeFileSync(dir + '/k.json', JSON.stringify(doc)); writeFileSync(dir + '/a.json', JSON.stringify(al)); writeFileSync(dir + '/e.json', JSON.stringify(ex));
  try { execFileSync('node', [V, dir + '/k.json', ...(scan ? [] : ['--no-consumer-scan'])], { stdio: 'pipe', env: { ...process.env, KNOWLEDGE_ALIASES: dir + '/a.json', KNOWLEDGE_EXTERNAL: dir + '/e.json' } }); return 0; } catch { return 1; } };
const D = (f) => { const d = J(base); f(d); return [d]; };
const pi = (f) => base.pairs.findIndex(f);
const deadly = pi((q) => q.danger === 'deadly'), unres = pi((q) => q.target.status === 'unresolved');
const cand = pi((q) => q.target.status === 'candidate'), candExt = pi((q) => q.target.status === 'candidate_external' && q.danger === 'deadly');
const unkTaxon = base.taxa.findIndex((t) => t.hazard === 'unknown');
const ev = { ref: 'x', reviewer: 'y', date: '2026-12-21' };
const extKey = Object.keys(baseEx.taxa)[0], alKey = Object.keys(baseAl.aliases)[0];
const cases = [
  ['current files pass (with app-consumer scan)', () => [J(base)], 0, true],
  // collections and ids
  ['missing collection: photos', () => D((d) => delete d.photos), 1],
  ['taxon without id', () => D((d) => delete d.taxa[0].id), 1],
  ['pair without id', () => D((d) => delete d.pairs[0].id), 1],
  ['photo without id', () => D((d) => delete d.photos[0].id), 1],
  ['duplicate taxon', () => D((d) => d.taxa.push(J(d.taxa[0]))), 1],
  ['source sha not pinned', () => D((d) => (d.source.sha = 'main')), 1],
  ['consumer declared', () => D((d) => (d.consumers = ['server.js'])), 1],
  // strict schema
  ['unknown root field', () => D((d) => (d.extra = 1)), 1],
  ['unknown taxon field', () => D((d) => (d.taxa[0].notes = 'x')), 1],
  ['unknown pair field (prose smuggled)', () => D((d) => (d.pairs[0].keyDifferences = ['x'])), 1],
  ['unknown photo field', () => D((d) => (d.photos[0].caption = 'x')), 1],
  ['invalid prose status', () => D((d) => (d.pairs[0].prose.status = 'reviewed')), 1],
  ['invalid target status', () => D((d) => (d.pairs[0].target.status = 'verified')), 1],
  // hazard and safety
  ['edibility field', () => D((d) => (d.taxa[0].edibility = 'edible')), 1],
  ['low-risk value', () => D((d) => (d.taxa[unkTaxon].hazard = 'low_risk')), 1],
  ['unreviewed taxon given a hazard below unknown', () => D((d) => (d.taxa[unkTaxon].hazard = 'not_flagged')), 1],
  ['taxon marked hazard-reviewed without evidence', () => D((d) => (d.taxa[0].hazardReview.status = 'reviewed')), 1],
  ['understated deadly pair', () => D((d) => (d.pairs[deadly].danger = 'toxic')), 1],
  ['unresolved pair danger invalid/safe', () => D((d) => (d.pairs[unres].danger = 'none')), 1],
  ['unknown pair drops general warning', () => D((d) => (d.pairs[unres].generalWarningRequired = false)), 1],
  // candidates never presented as reviewed/resolved
  ['candidate alias target marked resolved', () => D((d) => { const t = d.pairs[cand].target; t.status = 'resolved'; t.via = 'guide_slug'; delete t.review; }), 1],
  ['unresolved target marked resolved', () => D((d) => { const t = d.pairs[unres].target; t.status = 'resolved'; t.taxon = d.taxa[0].id; t.via = 'guide_slug'; }), 1],
  ['candidate labelled reviewed_alias', () => D((d) => (d.pairs[cand].target.via = 'reviewed_alias')), 1],
  ['candidate target review=reviewed', () => D((d) => (d.pairs[cand].target.review = 'reviewed')), 1],
  ['alias file marks alias reviewed without evidence', () => { const a = J(baseAl); a.aliases[alKey].review = 'reviewed'; return [J(base), a]; }, 1],
  ['alias evidence missing authority', () => { const a = J(baseAl); a.aliases[alKey].review = 'reviewed'; a.aliases[alKey].evidence = ev; return [J(base), a]; }, 1],
  ['external candidate understated (deadly → toxic)', () => D((d) => (d.pairs[candExt].danger = 'toxic')), 1],
  ['external key missing', () => D((d) => (d.pairs[candExt].target.external = 'ext:nope')), 1],
  ['external verified without evidence', () => { const e = J(baseEx); e.taxa[extKey].status = 'verified'; return [J(base), undefined, e]; }, 1],
  ['external verified on tertiary source only', () => { const e = J(baseEx); e.taxa[extKey].status = 'verified'; e.taxa[extKey].evidence = { ...ev, sources: ['w'] }; return [J(base), undefined, e]; }, 1],
  ['external source not a URL', () => { const e = J(baseEx); e.taxa[extKey].sources[0].url = 'wikipedia'; return [J(base), undefined, e]; }, 1],
  ['external source type invalid', () => { const e = J(baseEx); e.taxa[extKey].sources[0].type = 'blog'; return [J(base), undefined, e]; }, 1],
  // photo rights, license, identity
  ['photo missing rights', () => D((d) => delete d.photos[0].rights), 1],
  ['evaluation cleared without evidence', () => D((d) => (d.photos[0].rights.evaluation = 'cleared')), 1],
  ['evaluation cleared using display evidence only', () => D((d) => { const p = d.photos.find((x) => x.license.version); p.rights.display = 'cleared'; p.rights.evaluation = 'cleared'; p.rights.evidence.display = { ...ev, termsReviewed: 'display' }; }), 1],
  ['evaluation evidence missing termsReviewed', () => D((d) => { const p = d.photos.find((x) => x.license.version); p.rights.evaluation = 'cleared'; p.rights.evidence.evaluation = { ...ev, termsReviewed: '' }; }), 1],
  ['rights evidence record without a claim', () => D((d) => (d.photos[0].rights.evidence.training = { ...ev, termsReviewed: 'x' })), 1],
  ['identity verified without authority', () => D((d) => { d.photos[0].identity.status = 'verified'; d.photos[0].identity.evidence = { ...ev, method: 'voucher', authority: '' }; }), 1],
  ['taxon hazard reviewed without primary source', () => D((d) => { d.taxa[0].hazardReview = { status: 'reviewed', evidence: { ...ev, sources: [{ type: 'tertiary', url: 'https://x.test' }] } }; }), 1],
  ['resolved by epithet substring only', () => D((d) => { const q = d.pairs.find((x) => x.target.status === 'resolved'); const tx = d.taxa.find((x) => x.id === q.target.taxon); q.target.name = 'Other ' + tx.scientificName.split(' ').pop(); }), 1],
  ['display cleared with evidence but license version null', () => D((d) => { const p = d.photos.find((x) => !x.license.version); p.rights.display = 'cleared'; p.rights.evidence = { ...ev, termsReviewed: 'display' }; }), 1],
  ['training granted without evidence', () => D((d) => (d.photos[0].rights.training = 'granted')), 1],
  ['training value invented', () => D((d) => (d.photos[0].rights.training = 'yes')), 1],
  ['identity verified without evidence', () => D((d) => (d.photos[0].identity.status = 'verified')), 1],
  ['view tag treated as verification', () => D((d) => { const p = d.photos.find((x) => x.view.tag); p.view.status = 'verified'; }), 1],
  ['location field', () => D((d) => (d.photos[0].lat = 43.8)), 1],
];
let pass = 0;
for (const [name, make, want, scan] of cases) { const ok = run(make(), scan) === want; pass += ok; console.log(ok ? 'PASS' : 'FAIL', name); }
console.log(`${pass}/${cases.length} PASS`); if (pass !== cases.length) process.exit(1);
