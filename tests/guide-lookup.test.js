const test = require('node:test');
const assert = require('node:assert/strict');
const { findGuide, refreshGuide } = require('../src/guide-lookup');
const pages = require('../species-lookup.json');
const numbers = require('../species-gbif.json');
const { aliases, otherSpecies } = require('../species-aliases.json');

const slug = (name, id) => findGuide(name, id).page?.slug ?? null;
const ABSENT = [undefined, null, ''];
const MALFORMED = [{}, [], [2554536], true, 'x', NaN];

test('own name: right, missing, unknown or unreadable number keeps the page', () => {
  assert.deepEqual(Object.keys(numbers).sort(), Object.keys(pages).sort());
  for (const [name, page] of Object.entries(pages)) {
    for (const id of [...ABSENT, ...MALFORMED, 999999999, ...numbers[name], ...numbers[name].map(String)]) assert.equal(slug(name, id), page.slug, `${name} ${String(id)}`);
  }
});

test('own name with the number of any other page: conflict, no page', () => {
  const names = Object.keys(pages);
  for (const name of names) for (const other of names) if (other !== name) for (const id of numbers[other]) {
    assert.deepEqual(findGuide(name, id), { page: null, conflict: true });
    assert.deepEqual(findGuide(name, String(id)), { page: null, conflict: true });
  }
  for (const id of Object.keys(otherSpecies)) assert.deepEqual(findGuide('Craterellus tubaeformis', Number(id)), { page: null, conflict: true });
});

test('other checked names: right number, or no number when the name means one species only', () => {
  assert.equal(Object.keys(aliases).length, 6);
  for (const [name, a] of Object.entries(aliases)) {
    assert.ok(pages[a.page] && !pages[name] && a.sources.length >= 3);
    assert.deepEqual([...a.gbifIds].sort(), [...new Set([...a.gbifIds, ...numbers[a.page]])].sort(), `${name}: has the page's numbers`);
    for (const id of [...a.gbifIds, ...a.gbifIds.map(String)]) assert.equal(slug(name, id), pages[a.page].slug);
    for (const id of ABSENT) assert.equal(slug(name, id), a.needsNumber ? null : pages[a.page].slug);
    for (const id of [...MALFORMED, 1, '1', 999999999, 5240325, 7882280]) assert.deepEqual(findGuide(name, id), { page: null, conflict: true }, `${name} ${String(id)}`);
    assert.equal(slug(` ${name[0].toUpperCase()}${name.slice(1)} `, a.gbifIds[0]), pages[a.page].slug);
  }
  assert.deepEqual(Object.keys(aliases).filter((n) => aliases[n].needsNumber), ['cantharellus tubaeformis']);
});

test('nothing is guessed: genus, common name, old shared names, held names, odd values', () => {
  for (const name of ['Inosperma', 'Lepista', 'Field Blewit', 'Deadly Fibrecap', 'Agaricus virosus', 'Inosperma erubescens var. x', 'Clitocybe rivulosa', 'Hygrocybe chromolimonea', 'Gloioxanthomyces chromolimoneus', 'constructor', '__proto__', '', null, undefined, 3, {}]) assert.deepEqual(findGuide(name), { page: null, conflict: false }, String(name));
});

test('saved match: a page that no longer fits is taken off, everything about danger and score stays', () => {
  const saved = (scientificName, gbifId) => ({ scientificName, gbifId, commonName: 'Name', score: 88, edible: 'Deadly poisonous', psychedelic: 'No', caution: 'Fatal poison', traits: ['Gills: white'], description: 'Text', representativeImage: 'https://x.test/a.jpg', story: 'Old story', regional: { a: 1 }, guideUrl: 'https://guide.orangutany.com/mushrooms/old', guideHeroImage: 'https://guide.orangutany.com/old.jpg', lookAlikes: [{ name: 'Old', slug: 'old', imageUrl: 'https://guide.orangutany.com/old.jpg', distinction: 'x' }, 'Plain name'] });
  const rest = ({ guideUrl, guideHeroImage, lookAlikes, story, regional, ...r }) => r;
  for (const [name, id] of [['Inocybe erubescens', 5240325], ['Craterellus tubaeformis', 7882280], ['Cantharellus tubaeformis', null], ['Inosperma erubescens', 1]]) {
    const m = refreshGuide(saved(name, id));
    assert.deepEqual([m.guideUrl, m.guideHeroImage, m.lookAlikes, m.story, m.regional], [null, null, ['Plain name'], null, null], name);
    assert.deepEqual(rest(m), { ...rest(saved(name, id)), numberConflict: true }); // the page draws no map from this number
  }
  const gone = refreshGuide(saved('Unlisted species', null)); // no page, but no contradiction either
  assert.deepEqual([gone.guideUrl, gone.lookAlikes, gone.story], [null, ['Plain name'], 'Old story']);
  const good = refreshGuide(saved('Inosperma erubescens', '10776858'));
  assert.equal(good.guideUrl, 'https://guide.orangutany.com/mushrooms/inocybe-erubescens');
  assert.ok(good.lookAlikes.length > 0 && good.lookAlikes.every((l) => l.slug !== 'old'));
  assert.deepEqual(rest(good), { ...rest(saved('Inosperma erubescens', '10776858')), numberConflict: false });
});

test('damaged saved rows do not crash', () => {
  for (const m of [null, undefined, 3, 'x']) assert.equal(refreshGuide(m), m);
  for (const m of [{}, { lookAlikes: null }, { lookAlikes: 'x', scientificName: 5 }]) assert.deepEqual(refreshGuide(m).lookAlikes, []);
});

test('no page names itself as its own look-alike, and every linked look-alike has a page', () => {
  const slugs = new Set(Object.values(pages).map((p) => p.slug));
  for (const p of Object.values(pages)) for (const l of p.lookAlikes) { assert.notEqual(l.slug, p.slug); if (l.slug) assert.ok(slugs.has(l.slug), l.slug); }
});

test('Trumpet Chanterelle keeps the poisonous look-alike of the page that was merged into it', () => {
  assert.ok(findGuide('Craterellus tubaeformis').page.lookAlikes.some((l) => l.slug === 'omphalotus-olearius'));
});
