// Negative tests: the validator must reject unsafe or broken knowledge files. Usage: node scripts/test-knowledge.mjs
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
const base = JSON.parse(readFileSync(new URL('../knowledge/v0.json', import.meta.url), 'utf8'));
const dir = mkdtempSync(tmpdir() + '/kv0-');
const run = (doc) => { const f = dir + '/k.json'; writeFileSync(f, JSON.stringify(doc)); try { execFileSync('node', [new URL('./validate-knowledge.mjs', import.meta.url).pathname, f], { stdio: 'pipe' }); return 0; } catch { return 1; } };
const clone = () => JSON.parse(JSON.stringify(base));
const deadlyPair = base.pairs.findIndex((q) => q.danger === 'deadly');
const cases = [
  ['current file passes', () => clone(), 0],
  ['edibility field rejected', () => { const d = clone(); d.taxa[0].edibility = 'edible'; return d; }, 1],
  ['understated deadly pair rejected', () => { const d = clone(); d.pairs[deadlyPair].danger = 'not_flagged'; return d; }, 1],
  ['noneAloneIsProof required', () => { const d = clone(); d.pairs[0].noneAloneIsProof = false; return d; }, 1],
  ['photo without licence rejected', () => { const d = clone(); d.photos[0].license = null; return d; }, 1],
  ['training rights cannot be assumed', () => { const d = clone(); d.photos[0].rights.training = 'yes'; return d; }, 1],
  ['location field rejected', () => { const d = clone(); d.taxa[0].lat = 43.8; return d; }, 1],
  ['unknown taxon in pair rejected', () => { const d = clone(); d.pairs[0].a = 'not-a-species'; return d; }, 1],
  ['duplicate taxon rejected', () => { const d = clone(); d.taxa.push({ ...d.taxa[0] }); return d; }, 1],
];
let pass = 0;
for (const [name, make, want] of cases) { const got = run(make()); const ok = got === want; pass += ok; console.log(ok ? 'PASS' : 'FAIL', name); }
console.log(`${pass}/${cases.length} PASS`); if (pass !== cases.length) process.exit(1);
