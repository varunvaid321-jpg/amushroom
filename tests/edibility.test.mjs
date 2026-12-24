// Edibility display rule (frontend/lib/edibility.ts), option A approved by
// Varun Dec 20 2026: a scan never gives an eating verdict. Pure function, no mocks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { edibilityView, matchMargin, isUncertain, hasDeadlyAlternate, NEVER_EAT_NOTE } from '../frontend/lib/edibility.ts';

const STRONG = { score: 92, margin: 40 };
const WEAK = { score: 45, margin: 5 };
const CLOSE = { score: 85, margin: 10 };
const LOWER = { score: 82, margin: -1 };
const LONE_HIGH = { score: 95, margin: null };
const LONE_LOW = { score: 60, margin: null };
const ALL = [STRONG, WEAK, CLOSE, LOWER, LONE_HIGH, LONE_LOW, { score: 80, margin: 15 }, { score: 79, margin: 50 }, { score: 80, margin: 14 }];

// Every label server.js inferEdible() returns, raw pass-throughs, and odd upstream values.
const POSITIVE = ['Edible (choice)', 'Edible', 'Edible when cooked', 'Caution', 'Edible with caution', 'Medicinal', 'yes', 'choice'];
const UNEXPECTED = ['Psychoactive', 'Some strange upstream label', 'Edible!! <b>great</b>', 'edible-ish'];
const NEGATIVE = ['Not edible', 'Non edible', 'non-edible', 'no', 'false', 'Never edible'];
const INEDIBLE = ['Inedible', 'inedible (bitter)'];
const TOXIC = ['Poisonous', 'toxic', 'Edible when cooked; poisonous raw', 'Toxic if eaten raw'];
const DEADLY = ['Deadly poisonous', 'deadly', 'Fatal', 'Lethal', 'unknown, possibly deadly', 'Unknown (possibly fatal)'];
const UNKNOWN = ['Unknown', '', null, undefined];
const EVERY = [...POSITIVE, ...UNEXPECTED, ...NEGATIVE, ...INEDIBLE, ...TOXIC, ...DEADLY, ...UNKNOWN];

const EATING_CLAIM = /\bedible\b(?!\s*unknown)/i;

test('no card or share label ever claims a mushroom is edible, for any label at any score', () => {
  for (const label of EVERY) for (const o of ALL) {
    const v = edibilityView(label, o);
    for (const text of [v.cardLabel, v.shareLabel]) {
      const negative = /\b(not|non|in)[\s-]?edible\b|INEDIBLE|NOT EDIBLE/i.test(text);
      assert.ok(negative || !EATING_CLAIM.test(text), `${label} ${JSON.stringify(o)} -> "${text}"`);
    }
  }
});

test('nothing is ever green or carries a leaf', () => {
  for (const label of EVERY) for (const o of ALL) {
    const v = edibilityView(label, o);
    assert.ok(['danger', 'neutral'].includes(v.tone), `${label}`);
    assert.notEqual(v.icon, 'leaf');
  }
});

test('deadly and toxic are red with poison help, even on weak matches', () => {
  for (const label of DEADLY) for (const o of ALL) {
    const v = edibilityView(label, o);
    assert.equal(v.tone, 'danger'); assert.equal(v.cardLabel, 'Deadly poisonous'); assert.equal(v.shareLabel, 'DEADLY'); assert.equal(v.showPoisonHelp, true);
  }
  for (const label of TOXIC) for (const o of ALL) {
    const v = edibilityView(label, o);
    assert.equal(v.tone, 'danger', label); assert.equal(v.shareLabel, 'TOXIC', label); assert.equal(v.showPoisonHelp, true);
  }
});

test('not edible and inedible are neutral (not claimed poisonous) and keep poison help', () => {
  for (const label of NEGATIVE) for (const o of ALL) {
    const v = edibilityView(label, o);
    assert.equal(v.tone, 'neutral', label); assert.equal(v.cardLabel, 'Not edible', label); assert.equal(v.shareLabel, 'NOT EDIBLE'); assert.equal(v.showPoisonHelp, true);
  }
  for (const label of INEDIBLE) for (const o of ALL) {
    const v = edibilityView(label, o);
    assert.equal(v.tone, 'neutral'); assert.equal(v.cardLabel, 'Inedible'); assert.equal(v.shareLabel, 'INEDIBLE'); assert.equal(v.showPoisonHelp, true);
  }
});

test('positive labels: strong match with a real runner-up reports the species only in the panel, beside the never-eat note', () => {
  for (const label of POSITIVE) for (const o of [STRONG, { score: 80, margin: 15 }]) {
    const v = edibilityView(label, o);
    assert.equal(v.cardLabel, 'Identification only', label);
    assert.equal(v.shareLabel, 'IDENTIFICATION ONLY');
    assert.match(v.panelLabel, /^Reported for this species: /);
    assert.equal(v.panelNote, NEVER_EAT_NOTE);
    assert.equal(v.showPoisonHelp, false);
  }
});

test('positive labels: weak, close, lower-ranked or lone-low matches make no edibility statement', () => {
  for (const label of POSITIVE) for (const o of [WEAK, CLOSE, LOWER, LONE_LOW, { score: 79, margin: 50 }, { score: 80, margin: 14 }]) {
    const v = edibilityView(label, o);
    assert.equal(v.cardLabel, 'Identification uncertain', `${label} ${JSON.stringify(o)}`);
    assert.equal(v.panelLabel, 'Identification uncertain');
    assert.equal(v.shareLabel, 'IDENTIFICATION UNCERTAIN');
    assert.equal(v.panelNote, NEVER_EAT_NOTE);
    assert.doesNotMatch(v.panelLabel, /edible/i);
  }
});

test('lone candidate or a deadly alternate: no reported-edibility line, never-eat note kept', () => {
  for (const label of POSITIVE) {
    for (const o of [LONE_HIGH, { ...STRONG, alternateDeadly: true }]) {
      const v = edibilityView(label, o);
      assert.doesNotMatch(v.panelLabel, /edible|medicinal|reported/i, `${label} ${JSON.stringify(o)}`);
      assert.equal(v.cardLabel, 'Identification only');
      assert.equal(v.panelNote, NEVER_EAT_NOTE);
    }
  }
});

test('unexpected upstream text is never echoed and is treated as unknown', () => {
  for (const label of UNEXPECTED) for (const o of ALL) {
    const v = edibilityView(label, o);
    for (const t of [v.cardLabel, v.panelLabel, v.shareLabel]) assert.ok(!t.toLowerCase().includes(label.toLowerCase()), `${label} echoed in "${t}"`);
    assert.equal(v.tone, 'neutral');
  }
});

test('hasDeadlyAlternate looks only at the other displayed candidates', () => {
  assert.equal(hasDeadlyAlternate(['Edible', 'Deadly poisonous'], 0), true);
  assert.equal(hasDeadlyAlternate(['Edible', 'Deadly poisonous'], 1), false);
  assert.equal(hasDeadlyAlternate(['Edible', 'Inedible', 'unknown, possibly deadly'], 0), true);
  assert.equal(hasDeadlyAlternate(['Edible', 'Poisonous'], 0), false);
});

test('unknown edibility', () => {
  for (const label of UNKNOWN) {
    assert.equal(edibilityView(label, STRONG).cardLabel, 'Edibility unknown');
    assert.equal(edibilityView(label, WEAK).cardLabel, 'Identification uncertain');
    assert.equal(edibilityView(label, STRONG).showPoisonHelp, false);
  }
});

test('edible top match above a deadly lower candidate: top is neutral, lower is red', () => {
  const scores = [88, 41];
  const top = edibilityView('Edible', { score: 88, margin: matchMargin(scores, 0), alternateDeadly: hasDeadlyAlternate(['Edible', 'Deadly poisonous'], 0) });
  const lower = edibilityView('Deadly poisonous', { score: 41, margin: matchMargin(scores, 1) });
  assert.equal(top.tone, 'neutral'); assert.equal(top.cardLabel, 'Identification only'); assert.equal(top.shareLabel, 'IDENTIFICATION ONLY');
  assert.doesNotMatch(top.panelLabel, /edible/i, 'no reported edibility above a deadly alternate');
  assert.equal(lower.tone, 'danger'); assert.equal(lower.showPoisonHelp, true);
});

test('matchMargin and isUncertain boundaries', () => {
  assert.equal(matchMargin([90, 60, 40], 0), 30);
  assert.equal(matchMargin([90, 60, 40], 1), -1);
  assert.equal(matchMargin([90], 0), null);
  assert.equal(isUncertain(80, 15), false);
  assert.equal(isUncertain(80, 14), true);
  assert.equal(isUncertain(79, null), true);
  assert.equal(isUncertain(95, null), false);
  assert.equal(isUncertain(95, -1), true);
});

test('match score colour is neutral at every band, and non-hazard share pills are grey', async () => {
  const { confidenceColor } = await import('../frontend/lib/format-utils.ts');
  const { TONE_SHARE } = await import('../frontend/lib/edibility.ts');
  for (const s of [0, 19, 49, 50, 79, 80, 95, 100]) assert.equal(confidenceColor(s), 'text-foreground', String(s));
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(TONE_SHARE.neutral.bg.slice(i, i + 2), 16));
  assert.ok(!(g > r + 8 && g > b + 8), `neutral share pill must not be green: ${TONE_SHARE.neutral.bg}`);
  assert.equal(TONE_SHARE.danger.bg, '#dc2626');
});
