// node --test tests/history.test.mjs (Node 22.18 or newer reads the .ts file directly)
import test from 'node:test'; import assert from 'node:assert/strict';
import { readHistory } from '../frontend/lib/history.ts';
const match = { rank: 1, commonName: 'Porcini', scientificName: 'Boletus edulis', confidence: 91 };
const row = { id: 'a1', createdAt: '2026-12-20T10:00:00.000Z', imageCount: 2, primaryMatch: 'Boletus edulis', primaryConfidence: 91, mixedSpecies: false, consistencyMessage: null, userStory: null, coverImageUrl: '/api/uploads/a1/cover-image', coverFileName: 'a.jpg', previewImages: [{ id: 1, role: 'extra', filename: 'a.jpg', mimeType: 'image/jpeg', previewUrl: '/x' }], topMatches: [match] };
test('an empty history is a real answer', () => assert.deepEqual(readHistory({ uploads: [] }), { uploads: [], missing: 0 }));
test('a good row stays exactly as it is', () => assert.deepEqual(readHistory({ uploads: [row] }), { uploads: [row], missing: 0 }));
test('a scan without a match, as the server stores it', () => { const r = readHistory({ uploads: [{ ...row, primaryMatch: null, primaryConfidence: null, topMatches: [] }] }); assert.equal(r.missing, 0); assert.equal(r.uploads[0].primaryMatch, ''); assert.equal(r.uploads[0].primaryConfidence, null); });
test('empty names and confidence in a match are fine', () => assert.equal(readHistory({ uploads: [{ ...row, topMatches: [{ rank: 1, commonName: null, scientificName: null, confidence: null }] }] }).missing, 0));
test('missing details do not break a row', () => { const { uploads: [r] } = readHistory({ uploads: [{ id: 'b', createdAt: row.createdAt }] }); assert.deepEqual([r.imageCount, r.primaryMatch, r.primaryConfidence, r.topMatches], [0, '', null, []]); });
test('unknown extra fields never reach the page', () => assert.equal('extra' in readHistory({ uploads: [{ ...row, extra: { a: 1 } }] }).uploads[0], false));
for (const bad of [null, undefined, {}, [], 'text', 7, { uploads: null }, { uploads: {} }, { uploads: 'x' }, { uploads: [null] }, { uploads: [{ id: 'x' }] }]) test(`not a history: ${JSON.stringify(bad)}`, () => assert.throws(() => readHistory(bad)));
const damaged = {
  'row is a list': [], 'row is text': 'x', 'id is an object': { ...row, id: {} }, 'id is a number': { ...row, id: 5 }, 'id is empty': { ...row, id: '' }, 'no date': { ...row, createdAt: 'never' }, 'date is a number': { ...row, createdAt: 5 },
  'name is an object': { ...row, primaryMatch: { bad: true } }, 'confidence is text': { ...row, primaryConfidence: '91' }, 'confidence is NaN': { ...row, primaryConfidence: NaN }, 'confidence over 100': { ...row, primaryConfidence: 101 }, 'confidence below 0': { ...row, primaryConfidence: -1 },
  'photo count is an object': { ...row, imageCount: {} }, 'photo count is half': { ...row, imageCount: 1.5 }, 'cover is an object': { ...row, coverImageUrl: {} }, 'story is an object': { ...row, userStory: {} }, 'photos are text': { ...row, previewImages: 'x' },
  'matches are an object': { ...row, topMatches: {} }, 'a match is null': { ...row, topMatches: [null] }, 'match name is an object': { ...row, topMatches: [{ ...match, commonName: { bad: true } }] }, 'match Latin name is a list': { ...row, topMatches: [{ ...match, scientificName: [{}] }] }, 'match confidence is text': { ...row, topMatches: [match, { ...match, confidence: 'high' }] }, 'same id twice': { ...row, id: 'good' },
};
for (const [name, value] of Object.entries(damaged)) test(`damaged, ${name}: left out and counted`, () => { const r = readHistory({ uploads: [{ ...row, id: 'good' }, value] }); assert.deepEqual([r.uploads.map((u) => u.id), r.missing], [['good'], 1]); });
