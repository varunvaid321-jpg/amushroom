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

/** 0 to 100, or null when it is not a usable number. The provider sends 0 to 1. */
function toPercent(value) {
  const n = typeof value === 'string' && value.trim() ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 100) return null;
  return Math.round(n <= 1 ? n * 100 : n);
}

const scoreOf = (s) => toPercent(s.probability ?? s.confidence ?? s.score);
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** The usable suggestions, best first, each species once. */
function readSuggestions(payload) {
  const list = payload?.result?.classification?.suggestions ?? payload?.result?.suggestions ?? payload?.suggestions;
  if (!Array.isArray(list)) throw new UnreadableAnswer('No suggestion list in the answer.');
  const usable = list
    .filter((s) => isObject(s) && scoreOf(s) !== null && (firstText(s.name) || firstText(s.details?.scientific_name)))
    .sort((a, b) => scoreOf(b) - scoreOf(a));
  if (list.length && !usable.length) throw new UnreadableAnswer('No readable suggestion in the answer.');
  const seen = new Set();
  return usable.filter((s) => {
    const key = (firstText(s.name) || firstText(s.details?.scientific_name)).toLowerCase();
    return !seen.has(key) && seen.add(key);
  });
}

/** True only when the provider itself says the photos probably show no mushroom. */
function saysNotMushroom(payload) {
  return payload?.result?.is_mushroom?.binary === false;
}

function inferEdible(details = {}) {
  const edible = details.edibility ?? details.edible ?? details.is_edible;
  if (typeof edible === 'string' && edible.trim()) {
    const labels = {
      choice: 'Edible (choice)',
      edible: 'Edible',
      'edible when cooked': 'Edible when cooked',
      caution: 'Caution',
      medicinal: 'Medicinal',
      inedible: 'Inedible',
      poisonous: 'Poisonous',
      deadly: 'Deadly poisonous'
    };
    return labels[edible.trim().toLowerCase()] || edible.trim();
  }
  if (typeof edible === 'boolean') return edible ? 'Edible' : 'Not edible';

  // Free text may only add a warning. It never makes something "Edible": "inedible" contains that word.
  const text = [details.edibility_description, details.toxicity, details.warning]
    .map(firstText)
    .join(' ')
    .toLowerCase()
    .replace(/\b(?:non|not|no)[\s-]+(?:known to be |considered )?(?:poisonous|toxic|deadly|lethal|fatal)\b/g, '');
  if (/deadly|lethal|fatal/.test(text)) return 'Deadly poisonous';
  if (/poison|toxic/.test(text)) return 'Poisonous';
  if (/\b(?:not|non)[\s-]+edible\b/.test(text)) return 'Not edible';
  if (/\binedible\b/.test(text)) return 'Inedible';
  return 'Unknown';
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

module.exports = { UnreadableAnswer, firstText, toPercent, scoreOf, readSuggestions, saysNotMushroom, inferEdible, buildWhyMatch };
