// Finds the guide page for a scientific name and checks it against the GBIF number, when there is one.
// Other names of the same species come only from species-aliases.json: a short list checked by hand, one source per line.
// Never add names in bulk or by common name: old names were used for different species, some of them deadly.
// Without these files a scan still works, only without guide links.
const load = (read) => { try { return read(); } catch { return {}; } };
const PAGES = load(() => require('../species-lookup.json'));
const NUMBERS = load(() => require('../species-gbif.json')); // page name -> its GBIF numbers, from scripts/species-gbif.py
const { aliases: ALIASES = {}, otherSpecies: OTHER_SPECIES = {} } = load(() => require('../species-aliases.json'));

const OWNER = new Map(Object.entries(NUMBERS).flatMap(([page, ids]) => ids.map((id) => [String(id), page])));
const readId = (id) => (typeof id === 'number' || typeof id === 'string' ? String(id).trim() : '');

/**
 * { page, conflict }. `conflict` means that the number says another species than the name, or that a name used for
 * two species came without a number that settles it. Then nothing of ours may be shown for this match.
 * An unknown number on a page's own name is not a conflict: GBIF has many numbers that we have not listed.
 */
function findGuide(scientificName, gbifId) {
  const name = typeof scientificName === 'string' ? scientificName.trim().toLowerCase() : '';
  const id = readId(gbifId);
  if (Object.hasOwn(PAGES, name)) {
    const conflict = (OWNER.has(id) && OWNER.get(id) !== name) || Object.hasOwn(OTHER_SPECIES, id);
    return { page: conflict ? null : PAGES[name], conflict };
  }
  if (!Object.hasOwn(ALIASES, name)) return { page: null, conflict: false };
  const alias = ALIASES[name];
  const absent = gbifId === null || gbifId === undefined || gbifId === '';
  const settled = absent ? !alias.needsNumber : alias.gbifIds.map(String).includes(id);
  return settled ? { page: PAGES[alias.page] || null, conflict: false } : { page: null, conflict: true };
}

const guideUrl = (page) => (page ? `https://guide.orangutany.com/mushrooms/${page.slug}` : null);

/** Puts today's guide page on a saved match, or takes an old one off. Names, scores, edibility and warnings stay. */
function refreshGuide(match) {
  if (!match || typeof match !== 'object') return match;
  const { page, conflict } = findGuide(match.scientificName, match.gbifId);
  match.guideUrl = guideUrl(page);
  match.guideHeroImage = page?.heroImage || null;
  if (page?.lookAlikes?.length) match.lookAlikes = page.lookAlikes.slice(0, 5);
  // Without a page only the names that came from the ID service (plain text) remain
  else if (!page) match.lookAlikes = (Array.isArray(match.lookAlikes) ? match.lookAlikes : []).filter((l) => typeof l === 'string');
  match.numberConflict = conflict; // the number stays on the saved scan, but the page must not draw a map from it
  if (conflict) { match.story = null; match.regional = null; }
  return match;
}

module.exports = { findGuide, guideUrl, refreshGuide };
