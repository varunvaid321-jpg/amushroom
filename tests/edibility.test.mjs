// Edibility display rule (lib/edibility.ts): every label the server can send,
// at strong and weak scores, top and lower matches. Pure function, no mocks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { edibilityView, matchMargin } from '../frontend/lib/edibility.ts';

const STRONG = { score: 92, margin: 40 };
const WEAK = { score: 45, margin: 5 };
const CLOSE = { score: 85, margin: 10 };
const LOWER = { score: 82, margin: -1 };
const ALONE = { score: 81, margin: null };

// Every label server.js inferEdible() can return, plus raw pass-throughs.
const LABELS = ['Edible (choice)', 'Edible', 'Edible when cooked', 'Caution', 'Medicinal', 'Inedible',
  'Poisonous', 'Deadly poisonous', 'Not edible', 'Unknown', '', 'toxic', 'Edible with caution', 'yes', 'no'];

test('nothing dangerous or non-edible is ever green, at any score', () => {
  for (const label of ['Inedible', 'Poisonous', 'Deadly poisonous', 'Not edible', 'toxic', 'no', 'Caution', 'Medicinal', 'Unknown', '']) {
    for (const o of [STRONG, WEAK, CLOSE, LOWER, ALONE]) {
      assert.notEqual(edibilityView(label, o).tone, 'safe', `${label} at ${JSON.stringify(o)}`);
    }
  }
});

test('danger labels are red with poison help', () => {
  for (const label of ['Poisonous', 'Deadly poisonous', 'Not edible', 'toxic', 'no']) {
    const v = edibilityView(label, STRONG);
    assert.equal(v.tone, 'danger', label);
    assert.equal(v.showPoisonHelp, true, label);
    assert.equal(v.icon, 'alert', label);
  }
  assert.equal(edibilityView('Deadly poisonous', WEAK).shareLabel, 'DEADLY');
});

test('Inedible is grey, never green, and keeps poison help', () => {
  const v = edibilityView('Inedible', STRONG);
  assert.equal(v.tone, 'neutral');
  assert.equal(v.label, 'Inedible');
  assert.equal(v.shareLabel, 'INEDIBLE');
  assert.equal(v.showPoisonHelp, true);
});

test('edible labels are green only for a strong, clearly-ahead top match', () => {
  for (const label of ['Edible (choice)', 'Edible', 'Edible when cooked', 'yes']) {
    assert.equal(edibilityView(label, STRONG).tone, 'safe', label);
    assert.equal(edibilityView(label, ALONE).tone, 'safe', label + ' alone');
    for (const o of [WEAK, CLOSE, LOWER, { score: 79, margin: 50 }, { score: 80, margin: 14 }]) {
      const v = edibilityView(label, o);
      assert.equal(v.tone, 'neutral', `${label} ${JSON.stringify(o)}`);
      assert.equal(v.label, 'Edible species, not confirmed');
      assert.equal(v.unconfirmed, true);
      assert.equal(v.icon, 'none');
    }
  }
  assert.equal(edibilityView('Edible', { score: 80, margin: 15 }).tone, 'safe', 'boundary 80/15');
});

test('caution is amber, unknown and medicinal are grey', () => {
  assert.equal(edibilityView('Caution', STRONG).tone, 'caution');
  assert.equal(edibilityView('Edible with caution', STRONG).tone, 'caution');
  assert.equal(edibilityView('Unknown', STRONG).label, 'Edibility Unknown');
  assert.equal(edibilityView('', STRONG).label, 'Edibility Unknown');
  assert.equal(edibilityView('Medicinal', STRONG).tone, 'neutral');
});

test('every label produces a view', () => {
  for (const label of LABELS) for (const o of [STRONG, WEAK]) assert.ok(edibilityView(label, o).label, label);
});

test('matchMargin: only the top match has a real margin', () => {
  assert.equal(matchMargin([90, 60, 40], 0), 30);
  assert.equal(matchMargin([90, 60, 40], 1), -1);
  assert.equal(matchMargin([90], 0), null);
});
