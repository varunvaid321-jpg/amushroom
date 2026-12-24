// Reading a scan answer, on the server (src/scan-result.js) and in the page (frontend/lib/scan-result.ts).
// Made-up answers only; no network. Run: node --test tests/scan-result.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readScan, UnreadableScan } from '../frontend/lib/scan-result.ts';
const { readSuggestions, saysNotMushroom, inferEdible, buildWhyMatch, toPercent, UnreadableAnswer } = createRequire(import.meta.url)('../src/scan-result.js');

const answer = (suggestions, extra = {}) => ({ result: { classification: { suggestions }, ...extra } });
const names = (list) => list.map((s) => s.name);

test('server: best first, each species once', () => {
  const s = readSuggestions(answer([{ name: 'B b', probability: 0.2 }, { name: 'A a', probability: 0.7 }, { name: 'a A', probability: 0.1 }]));
  assert.deepEqual(names(s), ['A a', 'B b']);
});
test('server: an empty list is no match, a missing or damaged list is an error', () => {
  assert.deepEqual(readSuggestions(answer([])), []);
  for (const bad of [{}, null, 'x', answer(null), answer({}), answer('x'), answer([null, 3]), answer([{ name: 'A a' }]), answer([{ probability: 0.9 }]), answer([{ name: 'A a', probability: 'high' }])])
    assert.throws(() => readSuggestions(bad), UnreadableAnswer, JSON.stringify(bad));
});
test('server: a damaged row does not take the good ones down', () => {
  assert.deepEqual(names(readSuggestions(answer([null, { name: 7, probability: 0.9 }, { name: 'A a', probability: 0.5 }]))), ['A a']);
});
test('server: scores', () => {
  for (const [v, want] of [[0.934, 93], [1, 100], [0, 0], [87, 87], ['0.5', 50], [-0.1, null], [101, null], [NaN, null], [Infinity, null], [null, null], [undefined, null], ['', null], [true, null]]) assert.equal(toPercent(v), want, String(v));
});
test('server: only a clear "no mushroom" counts', () => {
  assert.equal(saysNotMushroom(answer([], { is_mushroom: { binary: false, probability: 0.02 } })), true);
  for (const x of [{ binary: true }, { probability: 0.02 }, { binary: 'false' }, null, undefined]) assert.equal(saysNotMushroom(answer([], { is_mushroom: x })), false);
});
test('server: free text never makes a mushroom edible', () => {
  for (const [d, want] of [
    [{ warning: 'Inedible, very bitter' }, 'Inedible'], [{ toxicity: 'not edible' }, 'Not edible'], [{ warning: 'Edible when young' }, 'Unknown'],
    [{ toxicity: 'Poisonous when raw' }, 'Poisonous'], [{ warning: 'Can be fatal' }, 'Deadly poisonous'], [{ toxicity: 'Not poisonous' }, 'Unknown'],
    [{ toxicity: 'not known to be toxic, but fatal cases exist' }, 'Deadly poisonous'], [{}, 'Unknown'], [{ edibility: '' }, 'Unknown'],
    [{ edibility: 'deadly' }, 'Deadly poisonous'], [{ edibility: 'inedible' }, 'Inedible'], [{ edibility: 'choice' }, 'Edible (choice)'], [{ edible: false }, 'Not edible'],
  ]) assert.equal(inferEdible(d), want, JSON.stringify(d));
});
test('server: notes never claim that a trait was seen in the photo', () => {
  const w = buildWhyMatch({ score: 91, traits: ['Edible species', 'White gills', 'Ring'], edibility: 'Deadly poisonous', psychoactive: 'No', uploadGuidance: { missingRecommendedRoles: [] } });
  assert.ok(!w.some((x) => /align|Edible/i.test(x)));
  assert.ok(w.some((x) => /compare with yours: White gills; Ring/.test(x)));
  assert.ok(w.some((x) => /toxicity/.test(x)));
});

const row = (o = {}) => ({ commonName: 'Death Cap', scientificName: 'Amanita phalloides', score: 80, edible: 'Deadly poisonous', psychedelic: 'No', traits: [], lookAlikes: [], whyMatch: [], ...o });
test('page: an answer that is not a scan is an error, an empty list is not', () => {
  for (const bad of [null, undefined, {}, [], 'x', { matches: null }, { matches: {} }, { matches: [null] }, { matches: [row({ score: '80' })] }]) assert.throws(() => readScan(bad), UnreadableScan, JSON.stringify(bad));
  assert.deepEqual(readScan({ matches: [] }).matches, []);
});
test('page: damaged rows are left out and counted, the rest is sorted', () => {
  const r = readScan({ matches: [row({ score: 40, commonName: 'Low' }), row({ score: 90, commonName: 'High' }), ...[NaN, Infinity, -1, 101, null].map((score) => row({ score })), row({ commonName: '', scientificName: null })] });
  assert.deepEqual(r.matches.map((m) => m.commonName), ['High', 'Low']);
  assert.equal(r.unreadable, 6);
});
test('page: missing fields get neutral values, never "edible"', () => {
  const [m] = readScan({ matches: [{ scientificName: 'X y', score: 50, edible: null, traits: 'x', lookAlikes: null, whyMatch: undefined, taxonomy: 'z', regional: {}, gbifId: '5' }] }).matches;
  assert.equal(m.commonName, 'X y'); assert.equal(m.edible, 'Unknown'); assert.equal(m.gbifId, null);
  assert.deepEqual([m.traits, m.lookAlikes, m.whyMatch, m.regional], [[], [], [], null]);
});
test('page: only ordinary web addresses get through', () => {
  const evil = 'javascript:alert(1)';
  const [m] = readScan({ matches: [row({ guideUrl: evil, wikiUrl: ' JavaScript:alert(1)', representativeImage: 'data:text/html,x', guideHeroImage: '//x', lookAlikes: ['Plain', null, { name: 'L', slug: '../x', imageUrl: evil, distinction: 5 }, { slug: 'no-name' }] })] }).matches;
  assert.deepEqual([m.guideUrl, m.wikiUrl, m.representativeImage, m.guideHeroImage], [null, '', '', null]);
  assert.deepEqual(m.lookAlikes, ['Plain', { name: 'L', slug: '', imageUrl: '', distinction: '' }]);
  assert.equal(readScan({ matches: [row({ wikiUrl: 'https://en.wikipedia.org/wiki/X' })] }).matches[0].wikiUrl, 'https://en.wikipedia.org/wiki/X');
});
test('page: old saved scans lose the unproven line', () => {
  assert.deepEqual(readScan({ matches: [row({ whyMatch: ['Key visual traits align: Ring.', 'Keep me'] })] }).matches[0].whyMatch, ['Keep me']);
});
test('page: flags are only true when they really are', () => {
  const r = readScan({ matches: [row()], notMushroom: 'yes', consistencyCheck: { likelyMixed: 1 }, quota_exceeded: 'x', uploadId: 5 });
  assert.deepEqual([r.notMushroom, r.consistencyCheck.likelyMixed, r.quotaExceeded, r.uploadId], [false, false, false, null]);
});
