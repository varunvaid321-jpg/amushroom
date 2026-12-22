#!/usr/bin/env node
// Strict validator for knowledge/v0.json (ID-PLATFORM A1, Doof DOOF-2033 / DOOF-2102). Exit 1 on any failure.
// Usage: node scripts/validate-knowledge.mjs [file] [--no-consumer-scan]
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = process.argv.slice(2).find((a) => !a.startsWith('--')) || join(ROOT, 'knowledge/v0.json');
const k = JSON.parse(readFileSync(file, 'utf8'));
const aliasFile = JSON.parse(readFileSync(process.env.KNOWLEDGE_ALIASES || join(ROOT, 'knowledge/aliases.json'), 'utf8'));
const extFile = JSON.parse(readFileSync(process.env.KNOWLEDGE_EXTERNAL || join(ROOT, 'knowledge/external-hazards.json'), 'utf8'));
const errs = []; const err = (m) => errs.push(m);
const rank = { deadly: 3, toxic: 2, unknown: 1 };
const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);
// Strict shape: every object may hold only these keys (all required unless listed in opt).
const strict = (o, keys, where, opt = []) => {
  if (!isObj(o)) return err(where + ': not an object');
  for (const x of Object.keys(o)) if (!keys.includes(x) && !opt.includes(x)) err(where + ': unknown field ' + x);
  for (const x of keys) if (!(x in o)) err(where + ': missing ' + x);
};
const oneOf = (v, set, where) => { if (!set.includes(v)) err(where + ': invalid value ' + JSON.stringify(v)); };
const date = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
// Evidence = who checked what, when, against which reference. Required before anything is cleared, verified or reviewed.
const evidenceOk = (e, where, extra = []) => {
  if (!isObj(e)) return err(where + ': evidence required');
  strict(e, ['ref', 'reviewer', 'date', ...extra], where + '.evidence');
  if (!e.ref || !e.reviewer || !date(e.date)) err(where + ': evidence needs ref, reviewer and YYYY-MM-DD date');
  for (const x of extra) if (!e[x] || (Array.isArray(e[x]) && !e[x].length)) err(where + ': evidence.' + x + ' must be non-empty');
};
const primaryOk = (sources, where) => { if (!Array.isArray(sources) || !sources.some((s) => isObj(s) && String(s.type).startsWith('primary') && /^https:\/\/\S+$/.test(s.url || ''))) err(where + ': needs a primary https source'); };

strict(k, ['schema', 'version', 'source', 'consumers', 'taxa', 'photos', 'pairs'], 'root');
if (k.schema !== 'orangutany.knowledge') err('schema name');
if (!/^\d+\.\d+\.\d+$/.test(k.version || '')) err('version must be semver');
if (isObj(k.source)) { strict(k.source, ['repo', 'sha', 'files'], 'source'); if (!/^[0-9a-f]{40}$/.test(k.source.sha || '')) err('source.sha must pin a full guide commit'); }
for (const c of ['taxa', 'photos', 'pairs']) if (!Array.isArray(k[c]) || !k[c].length) err('missing collection: ' + c);
if (!Array.isArray(k.consumers) || k.consumers.length) err('consumers must be an empty list (nothing may use v0 yet)');
if (/edib|low[_ -]?risk|safe_to_eat|"safe"/i.test(JSON.stringify(k))) err('edibility or safety/low-risk wording present');

const ids = new Set(); const tax = new Map();
for (const [i, t] of (k.taxa || []).entries()) {
  const w = 'taxon ' + (t?.id || '#' + i);
  strict(t, ['id', 'rank', 'group', 'scientificName', 'commonName', 'ids', 'hazard', 'guideFlag', 'hazardSource', 'hazardReview', 'ext'], w);
  if (!t.id) err(w + ': id missing'); else if (ids.has(t.id)) err('duplicate ' + w);
  ids.add(t.id); tax.set(t.id, t);
  if (!t.scientificName) err(w + ': scientificName missing');
  oneOf(t.hazard, ['deadly', 'toxic', 'unknown'], w + '.hazard');
  oneOf(t.guideFlag, ['deadly', 'toxic', 'not_flagged'], w + '.guideFlag');
  if (t.guideFlag !== 'not_flagged' && t.hazard !== t.guideFlag) err(w + ': hazard below guide flag');
  if (isObj(t.hazardReview)) { oneOf(t.hazardReview.status, ['unreviewed', 'reviewed'], w + '.hazardReview.status');
    if (t.hazardReview.status === 'reviewed') { strict(t.hazardReview, ['status', 'evidence'], w + '.hazardReview'); evidenceOk(t.hazardReview.evidence, w + '.hazardReview', ['sources']); primaryOk(t.hazardReview.evidence?.sources, w + '.hazardReview'); }
    else strict(t.hazardReview, ['status'], w + '.hazardReview'); } else err(w + ': hazardReview missing');
  // A not-flagged taxon stays 'unknown' until a reviewed hazard says otherwise.
  if (t.guideFlag === 'not_flagged' && t.hazard !== 'unknown' && t.hazardReview?.status !== 'reviewed') err(w + ': unreviewed not-flagged taxon must be unknown');
}
const pids = new Set();
for (const [i, p] of (k.photos || []).entries()) {
  const w = 'photo ' + (p?.id || '#' + i);
  strict(p, ['id', 'taxon', 'url', 'published', 'author', 'sourceUrl', 'license', 'rights', 'identity', 'view'], w);
  if (!p.id) err(w + ': id missing'); else if (pids.has(p.id)) err('duplicate ' + w); pids.add(p.id);
  if (!ids.has(p.taxon)) err(w + ': taxon unknown');
  if (!p.author || !p.sourceUrl) err(w + ': author/source missing');
  oneOf(p.published, ['guide'], w + '.published');
  strict(p.license, ['name', 'url', 'version'], w + '.license', ['basis']);
  if (!p.license?.name) err(w + ': license name missing');
  if (isObj(p.rights)) {
    strict(p.rights, ['display', 'evaluation', 'training', 'evidence'], w + '.rights');
    oneOf(p.rights.display, ['unverified', 'cleared'], w + '.rights.display');
    oneOf(p.rights.evaluation, ['unverified', 'cleared', 'excluded'], w + '.rights.evaluation');
    oneOf(p.rights.training, ['not_granted', 'granted'], w + '.rights.training');
    // Separate evidence per right: each claim needs its own record; no record may exist without its claim.
    strict(p.rights.evidence, ['display', 'evaluation', 'training'], w + '.rights.evidence');
    const claim = { display: p.rights.display === 'cleared', evaluation: p.rights.evaluation === 'cleared', training: p.rights.training === 'granted' };
    for (const r of ['display', 'evaluation', 'training']) {
      const e = p.rights.evidence?.[r];
      if (claim[r]) evidenceOk(e, w + '.rights.' + r, ['termsReviewed']);
      else if (e !== null && e !== undefined) err(w + ': ' + r + ' evidence present without a claim');
    }
    // Clearance needs an exact license version, or an explicit public-domain basis.
    if (Object.values(claim).some(Boolean) && !p.license?.version && p.license?.basis !== 'public_domain') err(w + ': clearance needs license version or public_domain basis');
  } else err(w + ': rights missing');
  if (isObj(p.identity)) { oneOf(p.identity.status, ['unverified', 'verified'], w + '.identity.status');
    strict(p.identity, ['status', 'evidence'], w + '.identity');
    if (p.identity.status === 'verified') evidenceOk(p.identity.evidence, w + '.identity', ['method', 'authority']);
    else if (p.identity.evidence !== null) err(w + ': identity evidence present while unverified'); } else err(w + ': identity missing');
  if (isObj(p.view)) { strict(p.view, ['tag', 'status'], w + '.view'); oneOf(p.view.status, ['none', 'tagged_not_independently_verified'], w + '.view.status');
    if (p.view.tag && p.view.status !== 'tagged_not_independently_verified') err(w + ': a view tag is not verification'); } else err(w + ': view missing');
}
const aliases = aliasFile.aliases || {}; const ext = extFile.taxa || {};
for (const [n, a] of Object.entries(aliases)) { const w = 'alias ' + n; strict(a, ['target', 'review', 'evidence'], w);
  oneOf(a.review, ['proposed', 'reviewed'], w + '.review');
  if (a.review === 'reviewed') evidenceOk(a.evidence, w, ['authority']); else if (a.evidence !== null) err(w + ': evidence present while proposed'); }
for (const [key, e] of Object.entries(ext)) { const w = 'external ' + key; strict(e, ['scientificName', 'hazard', 'toxins', 'status', 'sources', 'evidence'], w);
  oneOf(e.hazard, ['deadly', 'toxic', 'unknown'], w + '.hazard'); oneOf(e.status, ['candidate', 'verified'], w + '.status');
  if (!Array.isArray(e.sources) || !e.sources.length) err(w + ': sources missing');
  for (const s of e.sources || []) { strict(s, ['type', 'url'], w + '.source'); oneOf(s.type, ['tertiary', 'primary_clinical', 'primary_mycological', 'authority'], w + '.source.type');
    if (!/^https:\/\/\S+$/.test(s.url || '')) err(w + ': source url must be https'); }
  if (e.status === 'verified') { evidenceOk(e.evidence, w, ['sources']); primaryOk(e.sources, w); }
  else if (e.evidence !== null) err(w + ': evidence present while candidate'); }

const pairIds = new Set();
for (const [i, q] of (k.pairs || []).entries()) {
  const w = 'pair ' + (q?.id || '#' + i);
  strict(q, ['id', 'a', 'target', 'danger', 'generalWarningRequired', 'prose'], w);
  if (!q.id) err(w + ': id missing'); else if (pairIds.has(q.id)) err('duplicate ' + w); pairIds.add(q.id);
  if (!ids.has(q.a)) err(w + ': a unknown');
  oneOf(q.danger, ['deadly', 'toxic', 'unknown'], w + '.danger');
  if (q.generalWarningRequired !== true) err(w + ': generalWarningRequired must be true');
  if (isObj(q.prose)) { strict(q.prose, ['status', 'ref'], w + '.prose'); oneOf(q.prose.status, ['quarantined'], w + '.prose.status'); } else err(w + ': prose missing');
  const t = q.target || {}; let hb;
  if (t.status === 'resolved') { strict(t, ['status', 'taxon', 'via', 'name'], w + '.target');
    // A name that only matches through a proposed alias can never be 'resolved'.
    { const tx0 = tax.get(t.taxon), n0 = String(t.name || '').toLowerCase();
      if (tx0 && !n0.includes(String(tx0.scientificName).toLowerCase()) && !n0.includes(String(tx0.commonName).toLowerCase())) err(w + ': resolved needs the full scientific or common name'); }
    if (aliases[t.name] && aliases[t.name].review !== 'reviewed') err(w + ': proposed alias presented as resolved'); oneOf(t.via, ['guide_slug'], w + '.target.via');
    if (!ids.has(t.taxon)) err(w + ': resolved target unknown'); hb = tax.get(t.taxon)?.hazard;
    // The guide's own look-alike name must name the resolved taxon (scientific, common, or species epithet).
    const tx = tax.get(t.taxon), nm = String(t.name || '').toLowerCase();
    if (tx && ![tx.scientificName, tx.commonName, String(tx.scientificName).split(' ').pop()].some((s) => s && nm.includes(String(s).toLowerCase()))) err(w + ': resolved name does not match taxon'); }
  else if (t.status === 'candidate' || t.status === 'candidate_external') {
    strict(t, ['status', t.status === 'candidate' ? 'taxon' : 'external', 'via', 'review', 'name'], w + '.target');
    oneOf(t.via, t.status === 'candidate' ? ['proposed_alias', 'guide_slug_uncorroborated'] : ['proposed_alias'], w + '.target.via'); oneOf(t.review, ['proposed'], w + '.target.review');
    if (t.via === 'proposed_alias') { const al = aliases[t.name];
      if (!al || al.target !== (t.taxon || t.external)) err(w + ': candidate without a matching alias entry'); else if (al.review !== 'proposed') err(w + ': alias review status mismatch'); }
    if (t.status === 'candidate') { if (!ids.has(t.taxon)) err(w + ': candidate taxon unknown'); hb = Math.max(rank[tax.get(t.taxon)?.hazard] ?? 1, 1); }
    else { if (!ext[t.external]) err(w + ': external key missing'); hb = Math.max(rank[ext[t.external]?.hazard] ?? 1, 1); }
    hb = Object.keys(rank).find((x) => rank[x] === hb);
  }
  else if (t.status === 'unresolved') { strict(t, ['status', 'name'], w + '.target'); if (!t.name) err(w + ': unresolved needs name'); hb = 'unknown'; }
  else err(w + ': invalid target status ' + JSON.stringify(t.status));
  const need = Math.max(rank[tax.get(q.a)?.hazard] ?? 1, rank[hb] ?? 1);
  if ((rank[q.danger] ?? -1) < need) err(w + ': danger understates (' + q.danger + ')');
}

// No app consumers: nothing outside knowledge/ and the knowledge scripts may reference v0.
if (!process.argv.includes('--no-consumer-scan')) {
  const skip = new Set(['node_modules', '.git', '.next', 'knowledge', 'data']);
  const allowed = new Set(['scripts/build-knowledge-v0.mjs', 'scripts/validate-knowledge.mjs', 'scripts/test-knowledge.mjs']);
  const walk = (d) => { for (const n of readdirSync(d)) { if (skip.has(n)) continue; const f = join(d, n); let s; try { s = statSync(f); } catch { continue; }
    if (s.isDirectory()) walk(f); else if (/\.(m?js|ts|tsx|json)$/.test(n) && s.size < 2e6 && !allowed.has(relative(ROOT, f)) && /knowledge\/v0|prose-v0|knowledge\/aliases|external-hazards/.test(readFileSync(f, 'utf8'))) err('app consumer found: ' + relative(ROOT, f)); } };
  walk(ROOT);
}
const c = (a, f) => (a || []).filter(f).length;
console.log(JSON.stringify({ sha: k.source?.sha, taxa: (k.taxa || []).length, unknownTaxa: c(k.taxa, (t) => t.hazard === 'unknown'), photos: (k.photos || []).length, pairs: (k.pairs || []).length,
  resolved: c(k.pairs, (q) => q.target?.status === 'resolved'), candidate: c(k.pairs, (q) => q.target?.status === 'candidate'),
  candidateExternal: c(k.pairs, (q) => q.target?.status === 'candidate_external'), unresolved: c(k.pairs, (q) => q.target?.status === 'unresolved'),
  deadlyPairs: c(k.pairs, (q) => q.danger === 'deadly'), errors: errs.length }));
if (errs.length) { console.error(errs.slice(0, 30).join('\n')); process.exit(1); }
