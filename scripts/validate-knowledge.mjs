#!/usr/bin/env node
// Validate knowledge/v0.json (ID-PLATFORM A1, Doof DOOF-2033). Exit 1 on any failure.
// Usage: node scripts/validate-knowledge.mjs [file] [--no-consumer-scan]
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = process.argv.slice(2).find((a) => !a.startsWith('--')) || join(ROOT, 'knowledge/v0.json');
const k = JSON.parse(readFileSync(file, 'utf8'));
const external = JSON.parse(readFileSync(join(ROOT, 'knowledge/external-hazards.json'), 'utf8'));
const errs = []; const err = (m) => errs.push(m);
const HAZ = new Set(['deadly', 'toxic', 'not_flagged_internal']);
const DANGER = new Set(['deadly', 'toxic', 'unknown', 'not_flagged_internal']);
const rank = { deadly: 3, toxic: 2, unknown: 1, not_flagged_internal: 0 };

if (k.schema !== 'orangutany.knowledge') err('schema name');
if (!/^\d+\.\d+\.\d+$/.test(k.version || '')) err('version must be semver');
if (!/^[0-9a-f]{40}$/.test(k.source?.sha || '')) err('source.sha must pin a full guide commit');
for (const c of ['taxa', 'photos', 'pairs']) if (!Array.isArray(k[c]) || !k[c].length) err('missing collection: ' + c);
if (!Array.isArray(k.consumers) || k.consumers.length) err('consumers must be an empty list (nothing may use v0 yet)');

// Never store or convey edibility; no prose; no user data or locations in the machine artifact.
const keys = new Set(); (function walk(o) { if (o && typeof o === 'object') for (const [kk, v] of Object.entries(o)) { if (!Array.isArray(o)) keys.add(kk); walk(v); } })(k);
for (const kk of keys) {
  if (/edib/i.test(kk)) err('edibility field present: ' + kk);
  if (/^(keyDifferences|distinction|text|description|summary)$/.test(kk)) err('prose field in machine artifact: ' + kk);
  if (/^(lat|lng|latitude|longitude|email|userId|location)$/i.test(kk)) err('forbidden field: ' + kk);
}
if (/low[_ -]?risk|safe_to_eat|"safe"/i.test(JSON.stringify(k))) err('a safety/low-risk value is present');

const ids = new Set();
for (const t of k.taxa || []) {
  if (!t.id) err('taxon without id'); else if (ids.has(t.id)) err('duplicate taxon ' + t.id);
  ids.add(t.id);
  if (!t.scientificName) err('scientificName missing: ' + t.id);
  if (!HAZ.has(t.hazard)) err('bad hazard ' + t.hazard + ' on ' + t.id);
  if (!t.hazardSource) err('hazardSource missing: ' + t.id);
}
const hz = (id) => (k.taxa || []).find((t) => t.id === id)?.hazard;
const pids = new Set();
for (const p of k.photos || []) {
  if (!p.id) { err('photo without id'); continue; }
  if (pids.has(p.id)) err('duplicate photo ' + p.id); pids.add(p.id);
  if (!ids.has(p.taxon)) err('photo taxon unknown: ' + p.id);
  if (!p.author || !p.sourceUrl) err('photo author/source missing: ' + p.id);
  if (!p.license?.name || !('version' in (p.license || {}))) err('photo license name/version field missing: ' + p.id);
  if (p.published !== 'guide') err('photo published status missing: ' + p.id);
  // Published is not cleared: rights must be explicit and training is never assumed.
  if (!['unverified', 'cleared'].includes(p.rights?.display) || !['unverified', 'cleared'].includes(p.rights?.evaluation)) err('photo display/evaluation rights missing: ' + p.id);
  if (!['not_granted', 'granted'].includes(p.rights?.training)) err('photo training rights invalid: ' + p.id);
  if (!['unverified', 'verified'].includes(p.identity?.status)) err('photo identity status missing: ' + p.id);
  if (p.view?.tag && p.view.status === 'verified') err('a view tag alone is not verification: ' + p.id);
}
const pairIds = new Set();
for (const q of k.pairs || []) {
  const where = 'pair ' + (q.id || '?');
  if (!q.id) err('pair without id'); else if (pairIds.has(q.id)) err('duplicate ' + where); pairIds.add(q.id);
  if (!ids.has(q.a)) err(where + ': a unknown');
  if (!DANGER.has(q.danger)) err(where + ': bad danger ' + q.danger);
  if (q.generalWarningRequired !== true) err(where + ': generalWarningRequired must be true');
  if (q.prose?.status !== 'quarantined' && q.prose?.status !== 'reviewed') err(where + ': prose status missing');
  if (q.prose?.status === 'reviewed') err(where + ': no prose is reviewed yet in v0');
  const t = q.target || {};
  let hb;
  if (t.status === 'resolved') { if (!ids.has(t.taxon)) err(where + ': resolved target unknown'); hb = hz(t.taxon); }
  else if (t.status === 'external') { if (!external[t.external]) err(where + ': external key missing'); else if (!external[t.external].source) err(where + ': external hazard without source'); hb = external[t.external]?.hazard; }
  else if (t.status === 'unresolved') { if (!t.name) err(where + ': unresolved needs name'); hb = 'unknown'; }
  else err(where + ': target status missing');
  // Danger must be at least the worse side; unknown never reads as safe.
  const need = Math.max(rank[hz(q.a)] ?? 1, rank[hb] ?? 1);
  if ((rank[q.danger] ?? -1) < need) err(where + ': danger understates (' + q.danger + ')');
}

// No app consumers: nothing outside knowledge/ and the knowledge scripts may reference v0.
if (!process.argv.includes('--no-consumer-scan')) {
  const skip = new Set(['node_modules', '.git', '.next', 'knowledge', 'data']);
  const allowed = new Set(['scripts/build-knowledge-v0.mjs', 'scripts/validate-knowledge.mjs', 'scripts/test-knowledge.mjs']);
  const walk = (d) => { for (const n of readdirSync(d)) { if (skip.has(n)) continue; const f = join(d, n); let s; try { s = statSync(f); } catch { continue; }
    if (s.isDirectory()) walk(f); else if (/\.(m?js|ts|tsx|json)$/.test(n) && s.size < 2e6 && !allowed.has(relative(ROOT, f)) && /knowledge\/v0|prose-v0/.test(readFileSync(f, 'utf8'))) err('app consumer found: ' + relative(ROOT, f)); } };
  walk(ROOT);
}
const c = (a, f) => (a || []).filter(f).length;
console.log(JSON.stringify({ sha: k.source?.sha, taxa: (k.taxa || []).length, photos: (k.photos || []).length, pairs: (k.pairs || []).length,
  unresolved: c(k.pairs, (q) => q.target?.status === 'unresolved'), external: c(k.pairs, (q) => q.target?.status === 'external'),
  deadlyPairs: c(k.pairs, (q) => q.danger === 'deadly'), unknownPairs: c(k.pairs, (q) => q.danger === 'unknown'),
  photosRightsCleared: c(k.photos, (p) => p.rights?.evaluation === 'cleared'), errors: errs.length }));
if (errs.length) { console.error(errs.slice(0, 30).join('\n')); process.exit(1); }
