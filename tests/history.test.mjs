// node --test tests/history.test.mjs (Node 22.18 or newer reads the .ts file directly)
import test from 'node:test'; import assert from 'node:assert/strict';
import { readHistory } from '../frontend/lib/history.ts';
const row = { id: 'a1', createdAt: '2026-12-20T10:00:00Z', imageCount: 2, primaryMatch: 'Boletus edulis', primaryConfidence: 91, topMatches: [{ rank: 1, commonName: 'Porcini', scientificName: 'Boletus edulis', confidence: 91 }] };
test('an empty history is a real answer', () => assert.deepEqual(readHistory({ uploads: [] }), []));
test('a good row stays as it is', () => assert.deepEqual(readHistory({ uploads: [row] }), [row]));
for (const bad of [null, undefined, {}, [], 'text', 7, { uploads: null }, { uploads: {} }, { uploads: 'x' }, { uploads: [null] }, { uploads: [{ id: 'x' }] }]) test(`not a history: ${JSON.stringify(bad)}`, () => assert.throws(() => readHistory(bad)));
test('one damaged row is left out', () => assert.equal(readHistory({ uploads: [null, row, { id: 'b', createdAt: 'never' }] }).length, 1));
test('missing details do not break a row', () => { const [r] = readHistory({ uploads: [{ id: 'b', createdAt: row.createdAt }] }); assert.deepEqual([r.imageCount, r.primaryMatch, r.primaryConfidence, r.topMatches], [0, '', null, []]); });
