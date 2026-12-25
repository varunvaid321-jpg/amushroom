// Reads the identification provider's answer. Pure functions, tested in tests/scan-result.test.mjs.
// A damaged answer is an error the user can retry; an empty list is an honest "no match". Never mix the two.

class UnreadableAnswer extends Error {}

function firstText(value) {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item === 'string' && item.trim()) return item.trim();
      if (item && typeof item.name === 'string' && item.name.trim()) return item.name.trim();
    }
  }
  if (value && typeof value === 'object' && typeof value.name === 'string' && value.name.trim()) {
    return value.name.trim();
  }
  return '';
}

/** 0 to 100, or null when damaged. The provider's contract is `probability`, a number from 0 to 1. Nothing is guessed. */
function scoreOf({ probability: p }) {
  return typeof p === 'number' && p >= 0 && p <= 1 ? Math.round(p * 100) : null;
}
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Missing details are fine. Damaged ones could have held the word "deadly", so that entry counts as unreadable. */
const detailsReadable = (s) => { const d = s.details ?? s.result; return d === undefined || d === null || isObject(d); };

/** The usable suggestions, best first, each species once, and how many could not be read (one could be a deadly one). */
function readSuggestions(payload) {
  const list = payload?.result?.classification?.suggestions ?? payload?.result?.suggestions ?? payload?.suggestions;
  if (!Array.isArray(list)) throw new UnreadableAnswer('No suggestion list in the answer.');
  const usable = list
    .filter((s) => isObject(s) && detailsReadable(s) && scoreOf(s) !== null && (firstText(s.name) || firstText(s.details?.scientific_name)))
    .sort((a, b) => scoreOf(b) - scoreOf(a));
  if (list.length && !usable.length) throw new UnreadableAnswer('No readable suggestion in the answer.');
  const byName = new Map();
  for (const s of usable) {
    const key = (firstText(s.name) || firstText(s.details?.scientific_name)).toLowerCase();
    // The same species again: shown once, but whatever the repeat says about danger still counts
    if (byName.has(key)) byName.get(key).repeats.push(s);
    else byName.set(key, { ...s, repeats: [] });
  }
  const suggestions = [...byName.values()];
  return { suggestions, unreadable: list.length - usable.length };
}

/** True only when the provider itself says the photos probably show no mushroom. */
function saysNotMushroom(payload) {
  return payload?.result?.is_mushroom?.binary === false;
}

const LABELS = {
  choice: 'Edible (choice)',
  edible: 'Edible',
  'edible when cooked': 'Edible when cooked',
  caution: 'Caution',
  medicinal: 'Medicinal',
  inedible: 'Inedible',
  poisonous: 'Poisonous',
  deadly: 'Deadly poisonous'
};
const allTexts = (v) => (Array.isArray(v) ? v.flatMap(allTexts) : [firstText(v)]).filter(Boolean);
const danger = (label) => (/deadly|lethal|fatal/i.test(label) ? 3 : /poison|toxic/i.test(label) ? 2 : /inedible|not edible/i.test(label) ? 1 : 0);
const FAVOURABLE = /^(edible|medicinal)/i;

/** What the free text warns about, or ''. Text never makes anything "Edible": "inedible" contains that word. */
function warningIn(details) {
  const text = [details.edibility_description, details.toxicity, details.warning]
    .flatMap(allTexts)
    .join('. ')
    .toLowerCase()
    .replace(/\b(?:non|not|no)[\s-]+(?:known to be |considered )?(?:poisonous|toxic|deadly|lethal|fatal)\b/g, '');
  if (/deadly|lethal|fatal/.test(text)) return 'Deadly poisonous';
  if (/poison|toxic/.test(text)) return 'Poisonous';
  if (/\b(?:not|non)[\s-]+edible\b/.test(text)) return 'Not edible';
  if (/\binedible\b/.test(text)) return 'Inedible';
  return '';
}

function claimsIn(details) {
  const labels = [details.edibility, details.edible, details.is_edible]
    .flatMap((v) => (typeof v === 'boolean' ? [v ? 'Edible' : 'Not edible'] : allTexts(v)))
    .map((l) => LABELS[l.toLowerCase()] || l);
  return [...labels, warningIn(details)].filter(Boolean);
}

/** Everything the answer says about eating one species, repeats included. The most dangerous claim wins; a clash is reported. */
function safetyOf(suggestion) {
  const claims = [suggestion, ...(suggestion.repeats || [])].flatMap((s) => claimsIn(s.details || s.result || {}));
  const edible = claims.reduce((worst, c) => (danger(c) > danger(worst) ? c : worst), claims[0] || 'Unknown');
  return { edible, conflicting: danger(edible) > 0 && claims.some((c) => FAVOURABLE.test(c)) };
}

/** What the page must warn about whatever it shows: dangerous species below the shown ones, and clashing claims. */
function scanWarnings(suggestions, shown) {
  return {
    conflicting: suggestions.some((s) => safetyOf(s).conflicting),
    moreDangers: suggestions.slice(shown)
      .map((s) => ({ commonName: firstText(s.details?.common_names) || firstText(s.name), score: scoreOf(s), edible: safetyOf(s).edible }))
      .filter((m) => danger(m.edible) >= 2 && m.score >= 1)
  };
}

/** Short notes under a match. Nothing here may claim that a trait was seen in the photo: nobody checked that. */
function buildWhyMatch({ score, traits, edibility, psychoactive, uploadGuidance }) {
  const reasons = [];

  if (score >= 80) reasons.push(`High match estimate (${score}%). An estimate is not proof.`);
  else if (score >= 55) reasons.push(`Moderate match estimate (${score}%).`);
  else reasons.push(`Low match estimate (${score}%). Treat as a hint only.`);

  const typical = traits.filter((t) => !/edib|poison|toxic/i.test(t)).slice(0, 2);
  if (typical.length) reasons.push(`Typical of this species, compare with yours: ${typical.join('; ')}.`);

  if (uploadGuidance.missingRecommendedRoles.length === 0) {
    reasons.push('You provided all core angles (top, gills, stalk, environment), which improves quality.');
  } else {
    reasons.push(`Adding photos of the ${uploadGuidance.missingRecommendedRoles.join(', ').replace(/, ([^,]*)$/, ' and $1')} could improve this identification.`);
  }

  if (/poison|deadly|toxic/i.test(String(edibility))) reasons.push('Safety signal indicates possible toxicity.');
  if (String(psychoactive).toLowerCase().includes('yes')) reasons.push('This species is known to contain psychoactive compounds.');

  return reasons;
}

module.exports = { UnreadableAnswer, firstText, scoreOf, readSuggestions, saysNotMushroom, safetyOf, scanWarnings, allTexts, buildWhyMatch };
