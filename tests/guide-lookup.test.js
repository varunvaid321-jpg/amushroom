const test = require('node:test');
const assert = require('node:assert/strict');
const { guideEntryFor } = require('../src/guide-lookup');
const pages = require('../species-lookup.json');
const { aliases } = require('../species-aliases.json');

const slug = (name, id) => guideEntryFor(name, id)?.slug ?? null;

test('every page is still found under its own name', () => {
  for (const [name, page] of Object.entries(pages)) assert.equal(slug(name), page.slug);
});

test('each other name finds the same page as the page name, with the number as text, as a number or missing', () => {
  assert.equal(Object.keys(aliases).length, 6);
  for (const [name, a] of Object.entries(aliases)) {
    assert.ok(pages[a.page], `${name}: page exists`);
    assert.ok(!pages[name], `${name}: not a page name itself`);
    assert.ok(a.sources.length >= 3 && a.gbifIds.length === 2);
    for (const id of [undefined, null, '', ...a.gbifIds, ...a.gbifIds.map(String)]) assert.equal(slug(name, id), pages[a.page].slug);
    assert.equal(slug(name[0].toUpperCase() + name.slice(1)), pages[a.page].slug);
  }
});

test('a GBIF number of something else means no page', () => {
  for (const name of Object.keys(aliases)) for (const id of [1, '1', 5240325, {}, [], 'x']) assert.equal(slug(name, id), null);
  assert.equal(slug('Cantharellus tubaeformis', 7882280), null); // same name by another author: Craterellus lutescens
});

test('nothing is guessed: genus, common name, old shared names, held names, odd values', () => {
  for (const name of ['Inosperma', 'Lepista', 'Field Blewit', 'Deadly Fibrecap', 'Agaricus virosus', 'Inosperma erubescens var. x', 'Clitocybe rivulosa', 'Hygrocybe chromolimonea', 'Gloioxanthomyces chromolimoneus', 'constructor', '__proto__', '', null, undefined, 3, {}]) assert.equal(slug(name), null, String(name));
});

test('no page names itself as its own look-alike, and every linked look-alike has a page', () => {
  const slugs = new Set(Object.values(pages).map((p) => p.slug));
  for (const p of Object.values(pages)) for (const l of p.lookAlikes) { assert.notEqual(l.slug, p.slug); if (l.slug) assert.ok(slugs.has(l.slug), l.slug); }
});

test('Trumpet Chanterelle keeps the poisonous look-alike of the page that was merged into it', () => {
  assert.ok(guideEntryFor('Craterellus tubaeformis').lookAlikes.some((l) => l.slug === 'omphalotus-olearius'));
});
