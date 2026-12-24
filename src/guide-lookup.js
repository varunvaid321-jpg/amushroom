// Finds the guide page for a scientific name.
// Other names of the same species come only from species-aliases.json: a short list checked by hand, one source per line.
// Never add names in bulk or by common name: old names were used for different species, some of them deadly.
// Without these files a scan still works, only without guide links.
const load = (read) => { try { return read(); } catch { return {}; } };
const PAGES = load(() => require('../species-lookup.json'));
const ALIASES = load(() => require('../species-aliases.json').aliases);

/** A page entry, or null. For another name, a GBIF number that does not belong to that species means no page. */
function guideEntryFor(scientificName, gbifId) {
  const name = typeof scientificName === 'string' ? scientificName.trim().toLowerCase() : '';
  if (Object.hasOwn(PAGES, name)) return PAGES[name];
  if (!Object.hasOwn(ALIASES, name)) return null;
  const alias = ALIASES[name];
  const hasId = gbifId !== null && gbifId !== undefined && gbifId !== '';
  if (hasId && !alias.gbifIds.map(String).includes(String(gbifId))) return null;
  return PAGES[alias.page] || null;
}

module.exports = { guideEntryFor };
