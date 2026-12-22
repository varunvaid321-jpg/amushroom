// Negative tests (Doof DOOF-2033): the validator must reject unsafe or incomplete knowledge files. Usage: node scripts/test-knowledge.mjs
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
const V = new URL('./validate-knowledge.mjs', import.meta.url).pathname;
const base = JSON.parse(readFileSync(new URL('../knowledge/v0.json', import.meta.url), 'utf8'));
const dir = mkdtempSync(tmpdir() + '/kv0-');
const run = (doc, scan = false) => { const f = dir + '/k.json'; writeFileSync(f, JSON.stringify(doc));
  try { execFileSync('node', [V, f, ...(scan ? [] : ['--no-consumer-scan'])], { stdio: 'pipe' }); return 0; } catch { return 1; } };
const C = () => JSON.parse(JSON.stringify(base));
const find = (f) => base.pairs.findIndex(f);
const deadly = find((q) => q.danger === 'deadly'), unres = find((q) => q.target.status === 'unresolved'), ext = find((q) => q.target.status === 'external' && q.danger === 'deadly');
const cases = [
  ['current file passes (with app-consumer scan)', () => C(), 0, true],
  ['missing collection: photos', () => { const d = C(); delete d.photos; return d; }, 1],
  ['taxon without id', () => { const d = C(); delete d.taxa[0].id; return d; }, 1],
  ['pair without id', () => { const d = C(); delete d.pairs[0].id; return d; }, 1],
  ['source sha not pinned', () => { const d = C(); d.source.sha = 'main'; return d; }, 1],
  ['consumer declared', () => { const d = C(); d.consumers = ['server.js']; return d; }, 1],
  ['edibility field', () => { const d = C(); d.taxa[0].edibility = 'edible'; return d; }, 1],
  ['unreviewed prose in machine file', () => { const d = C(); d.pairs[0].keyDifferences = ['x']; return d; }, 1],
  ['prose marked reviewed', () => { const d = C(); d.pairs[0].prose.status = 'reviewed'; return d; }, 1],
  ['understated deadly pair', () => { const d = C(); d.pairs[deadly].danger = 'not_flagged_internal'; return d; }, 1],
  ['unresolved pair treated as safe', () => { const d = C(); d.pairs[unres].danger = 'not_flagged_internal'; return d; }, 1],
  ['unknown pair drops general warning', () => { const d = C(); d.pairs[unres].generalWarningRequired = false; return d; }, 1],
  ['external deadly (alias) understated', () => { const d = C(); d.pairs[ext].danger = 'toxic'; return d; }, 1],
  ['external key without entry', () => { const d = C(); d.pairs[ext].target.external = 'ext:nope'; return d; }, 1],
  ['low-risk value present', () => { const d = C(); d.taxa[0].hazard = 'low_risk'; return d; }, 1],
  ['photo missing rights', () => { const d = C(); delete d.photos[0].rights; return d; }, 1],
  ['photo missing license version field', () => { const d = C(); delete d.photos[0].license.version; return d; }, 1],
  ['training rights assumed', () => { const d = C(); d.photos[0].rights.training = 'yes'; return d; }, 1],
  ['view tag treated as verification', () => { const d = C(); const p = d.photos.find((x) => x.view.tag); p.view.status = 'verified'; return d; }, 1],
  ['location field', () => { const d = C(); d.taxa[0].lat = 43.8; return d; }, 1],
  ['duplicate taxon', () => { const d = C(); d.taxa.push({ ...d.taxa[0] }); return d; }, 1],
];
let pass = 0;
for (const [name, make, want, scan] of cases) { const ok = run(make(), scan) === want; pass += ok; console.log(ok ? 'PASS' : 'FAIL', name); }
console.log(`${pass}/${cases.length} PASS`); if (pass !== cases.length) process.exit(1);
