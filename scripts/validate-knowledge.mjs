#!/usr/bin/env node
// Validate knowledge/v0.json (ID-PLATFORM A1). Exit 1 on any failure. Usage: node scripts/validate-knowledge.mjs [file]
import { readFileSync } from 'node:fs';
const file = process.argv.slice(2).find((a) => !a.startsWith('--')) || new URL('../knowledge/v0.json', import.meta.url);
const k = JSON.parse(readFileSync(file, 'utf8'));
const errs = [];
const err = (m) => errs.push(m);
const HAZ = new Set(['deadly', 'toxic', 'not_flagged']);
const PAIR_DANGER = new Set(['deadly', 'toxic', 'not_flagged', 'unknown']);
const RIGHTS = { display: new Set(['guide_published']), evaluation: new Set(['unreviewed', 'granted', 'denied']), training: new Set(['not_granted', 'granted']) };

if (k.schema !== 'orangutany.knowledge') err('schema name');
if (!/^\d+\.\d+\.\d+$/.test(k.version || '')) err('version must be semver');
const text = JSON.stringify(k);
// Never store or convey edibility (Doof DOOF-2004).
const keys = new Set(); (function walk(o) { if (o && typeof o === 'object') for (const [kk, v] of Object.entries(o)) { if (!Array.isArray(o)) keys.add(kk); walk(v); } })(k);
for (const kk of keys) if (/edib/i.test(kk)) err('an edibility field is present: ' + kk);
// Edibility WORDING inside copied guide text is a content warning for review, not a schema failure.
const eatWords = /\b(edible|edibles|inedible|good to eat|choice|delicious|safe to eat|eaten)\b/i;
const eatPairs = (k.pairs || []).map((q, i) => [i, q]).filter(([, q]) => q.keyDifferences.some((d) => eatWords.test(d)));
// No user data or locations in this file.
for (const bad of ['"lat"', '"lng"', '"latitude"', '"longitude"', '"email"', '"userId"']) if (text.includes(bad)) err('forbidden field ' + bad);

const ids = new Set();
for (const t of k.taxa || []) {
  if (!t.id || ids.has(t.id)) err('taxon id missing/duplicate: ' + t.id);
  ids.add(t.id);
  if (!t.scientificName) err('scientificName missing: ' + t.id);
  if (!HAZ.has(t.hazard)) err('bad hazard ' + t.hazard + ' on ' + t.id);
  if (!t.group || !t.rank) err('group/rank missing: ' + t.id);
}
const pids = new Set();
for (const p of k.photos || []) {
  if (pids.has(p.id)) err('duplicate photo ' + p.id);
  pids.add(p.id);
  if (!ids.has(p.taxon)) err('photo taxon unknown: ' + p.id);
  for (const f of ['author', 'license', 'sourceUrl']) if (!p[f]) err('photo ' + f + ' missing: ' + p.id);
  for (const [r, ok] of Object.entries(RIGHTS)) if (!ok.has(p.rights?.[r])) err('photo rights.' + r + ' invalid: ' + p.id);
}
for (const [i, q] of (k.pairs || []).entries()) {
  if (!ids.has(q.a)) err('pair ' + i + ' a unknown: ' + q.a);
  if (q.b ? !ids.has(q.b) : !q.bName) err('pair ' + i + ' needs b (known taxon) or bName');
  if (!PAIR_DANGER.has(q.danger)) err('pair ' + i + ' bad danger ' + q.danger);
  if (q.noneAloneIsProof !== true) err('pair ' + i + ' must set noneAloneIsProof');
  if (!Array.isArray(q.keyDifferences) || !q.keyDifferences.length) err('pair ' + i + ' keyDifferences empty');
  // Danger must be at least the worse of the two known hazards.
  const h = [q.a, q.b].filter(Boolean).map((x) => (k.taxa.find((t) => t.id === x) || {}).hazard);
  if (h.includes('deadly') && q.danger !== 'deadly') err('pair ' + i + ' danger understates deadly');
  if (!h.includes('deadly') && h.includes('toxic') && !['toxic', 'deadly'].includes(q.danger)) err('pair ' + i + ' danger understates toxic');
}
const n = (arr, f) => (arr || []).filter(f).length;
console.log(JSON.stringify({
  taxa: (k.taxa || []).length, deadly: n(k.taxa, (t) => t.hazard === 'deadly'), toxic: n(k.taxa, (t) => t.hazard === 'toxic'),
  photos: (k.photos || []).length, pairs: (k.pairs || []).length, deadlyPairs: n(k.pairs, (q) => q.danger === 'deadly'),
  externalPairs: n(k.pairs, (q) => !q.b), pairsWithEatingWords: eatPairs.length, errors: errs.length,
}));
if (process.argv.includes('--list-eating')) for (const [i, q] of eatPairs) console.log('EAT', i, q.a, '→', q.b || q.bName);
if (errs.length) { console.error(errs.slice(0, 30).join('\n')); process.exit(1); }
