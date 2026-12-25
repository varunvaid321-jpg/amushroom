// Reading a scan answer, on the server (src/scan-result.js) and in the page (frontend/lib/scan-result.ts).
// Made-up answers only; no network. Run: node --test tests/scan-result.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readScan, UnreadableScan } from '../frontend/lib/scan-result.ts';
import { resultNotice } from '../frontend/lib/edibility.ts';
const { readSuggestions, saysNotMushroom, safetyOf, scanWarnings, buildWhyMatch, scoreOf, UnreadableAnswer } = createRequire(import.meta.url)('../src/scan-result.js');

const answer = (suggestions, extra = {}) => ({ result: { classification: { suggestions }, ...extra } });
const inferEdible = (details) => safetyOf({ details }).edible;
const names = (list) => list.map((s) => s.name);

test('server: best first, each species once', () => {
  const { suggestions: s } = readSuggestions(answer([{ name: 'B b', probability: 0.2 }, { name: 'A a', probability: 0.7 }, { name: 'a A', probability: 0.1 }]));
  assert.deepEqual(names(s), ['A a', 'B b']);
});
test('server: an empty list is no match, a missing or damaged list is an error', () => {
  assert.deepEqual(readSuggestions(answer([])), { suggestions: [], unreadable: 0 });
  for (const bad of [{}, null, 'x', answer(null), answer({}), answer('x'), answer([null, 3]), answer([{ name: 'A a' }]), answer([{ probability: 0.9 }]), answer([{ name: 'A a', probability: 'high' }])])
    assert.throws(() => readSuggestions(bad), UnreadableAnswer, JSON.stringify(bad));
});
test('server: a damaged row does not take the good ones down', () => {
  const r = readSuggestions(answer([null, { name: 7, probability: 0.9 }, { name: 'A a', probability: 0.5 }]));
  assert.deepEqual([names(r.suggestions), r.unreadable], [['A a'], 2]);
  // Doof's case: the damaged row was the deadly one, so it has to be counted
  const d = readSuggestions({ suggestions: [{ name: 'Amanita phalloides', probability: 'broken' }, { name: 'Agaricus campestris', probability: 0.9 }] });
  assert.deepEqual([names(d.suggestions), d.unreadable], [['Agaricus campestris'], 1]);
});
test('server: scores', () => {
  for (const [v, want] of [[0.934, 93], [1, 100], [0, 0], [1.01, null], [87, null], ['0.5', null], [-0.1, null], [NaN, null], [Infinity, null], [null, null], [undefined, null], [true, null]]) assert.equal(scoreOf({ probability: v }), want, String(v));
  assert.equal(scoreOf({ confidence: 0.9, score: 90 }), null); // not in the provider's contract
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
    // A danger in the text outranks every milder label
    [{ edibility: 'edible', warning: 'Fatal poison' }, 'Deadly poisonous'], [{ is_edible: true, toxicity: 'Toxic' }, 'Poisonous'], [{ edibility: 'medicinal', warning: 'lethal' }, 'Deadly poisonous'],
    [{ edibility: 'poisonous', warning: 'Can be fatal' }, 'Deadly poisonous'], [{ edibility: 'deadly', toxicity: 'toxic' }, 'Deadly poisonous'], [{ edibility: 'choice', warning: 'not edible' }, 'Not edible'],
    [{ edibility: 'edible', toxicity: 'Not poisonous' }, 'Edible'],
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
test('page: rows the server left out are counted too', () => {
  assert.equal(readScan({ matches: [row(), null], unreadable: 2 }).unreadable, 3);
  for (const bad of ['2', -1, 1.5, null]) assert.equal(readScan({ matches: [row()], unreadable: bad }).unreadable, 0);
});
const notice = (matches, o = {}, named = matches.filter((m) => m.score >= 30).length) => resultNotice({ matches: matches.map(([commonName, score, edible]) => ({ commonName, score, edible })), moreDangers: [], notMushroom: false, mixed: false, unreadable: 0, conflicting: false, ...o }, named);
test('notice: a dangerous match is always named, however low', () => {
  const n = notice([['Field Mushroom', 95, 'Edible'], ['Death Cap', 29, 'Deadly poisonous'], ['Yellow Stainer', 2, 'Poisonous']]);
  assert.match(n.text, /Death Cap \(29%, deadly\), Yellow Stainer \(2%, poisonous\)/); assert.ok(n.doubtful && n.strong);
  assert.match(notice([['Death Cap', 95, 'Deadly poisonous']], {}, 0).text, /Death Cap \(95%, deadly\)/); // locked teaser
  const calm = notice([['Field Mushroom', 95, 'Edible'], ['Horse Mushroom', 3, 'Edible']]);
  assert.ok(!calm.doubtful && !calm.strong && !calm.danger);
});
test('notice: any problem makes a high score doubtful, and the never-eat line is always there', () => {
  for (const o of [{ notMushroom: true }, { mixed: true }, { unreadable: 1 }, { conflicting: true }, {}]) {
    const n = notice([['Field Mushroom', 95, 'Edible'], ['Other', 40, 'Unknown']], o);
    assert.equal(n.doubtful, Object.keys(o).length > 0); assert.match(n.text, /Never eat a wild mushroom/);
  }
});
test('server: the most dangerous claim about a species wins, wherever it stands', () => {
  for (const [d, want, clash] of [
    [{ edibility: 'edible', edible: false, is_edible: false }, 'Not edible', true], [{ edibility: 'edible', warning: ['Mild smell', 'Fatal poisoning'] }, 'Deadly poisonous', true],
    [{ edibility: ['edible', 'poisonous'] }, 'Poisonous', true], [{ is_edible: true, edibility: 'deadly' }, 'Deadly poisonous', true],
    [{ edibility: 'poisonous', warning: 'Toxic' }, 'Poisonous', false], [{ edibility: 'edible', is_edible: true }, 'Edible', false], [{ edibility: 'caution', warning: 'Toxic raw' }, 'Poisonous', false], [{}, 'Unknown', false],
  ]) assert.deepEqual(safetyOf({ details: d }), { edible: want, conflicting: clash }, JSON.stringify(d));
});
test('server: a repeat of a species is shown once but its danger is kept', () => {
  const { suggestions, unreadable } = readSuggestions(answer([{ name: 'A a', probability: 0.93, details: { edibility: 'edible' } }, { name: 'a A', probability: 0.5, details: { edibility: 'deadly' } }]));
  assert.deepEqual([suggestions.length, unreadable, scoreOf(suggestions[0]), safetyOf(suggestions[0])], [1, 0, 93, { edible: 'Deadly poisonous', conflicting: true }]);
});
test('server: dangerous species below the shown ones are reported', () => {
  const s = (name, probability, edibility) => ({ name, probability, details: { edibility, common_names: [name + '!'] } });
  const { suggestions } = readSuggestions(answer([s('A', 0.5, 'edible'), s('B', 0.2, 'choice'), s('C', 0.1, 'edible'), s('D', 0.09, 'deadly'), s('E', 0.05, 'edible'), s('F', 0.04, 'poisonous'), s('G', 0.001, 'deadly')]));
  assert.deepEqual(scanWarnings(suggestions, 3), { conflicting: false, moreDangers: [{ commonName: 'D!', score: 9, edible: 'Deadly poisonous' }, { commonName: 'F!', score: 4, edible: 'Poisonous' }] });
});
test('page: dangers without a card reach the notice, at most three by name', () => {
  const more = ['D', 'E', 'F', 'G'].map((commonName) => ({ commonName, score: 5, edible: 'Deadly poisonous' }));
  const r = readScan({ matches: [row({ commonName: 'Field', edible: 'Edible', score: 95 })], moreDangers: [...more, null, 'x'], conflicting: 'yes' });
  assert.equal(r.moreDangers.length, 4); assert.equal(r.conflicting, false);
  assert.match(resultNotice({ ...r, mixed: false }, 1).text, /D \(5%, deadly\), E \(5%, deadly\), F \(5%, deadly\) and 1 more\./);
  assert.deepEqual(readScan({ matches: [row()] }).moreDangers, []);
});

test("damaged details count as unreadable: they could have said deadly", () => {
  const read = readSuggestions({ suggestions: [{ name: "Agaricus campestris", probability: 0.9 }, { name: "Amanita virosa", probability: 0.4, details: "oops" }] });
  assert.equal(read.unreadable, 1);
  assert.deepEqual(read.suggestions.map((s) => s.name), ["Agaricus campestris"]);
  assert.throws(() => readSuggestions({ suggestions: [{ name: "Amanita virosa", probability: 0.4, details: "oops" }] }));
});
