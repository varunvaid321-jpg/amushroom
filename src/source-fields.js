'use strict';
// The ID service sends a description and a photo as small records: { value, citation, license_name, license_url }.
// This file decides if we may show one, and with which credit. Not used by the scan page yet: wiring it in needs its own review.
// Rule: no clear author or source, or no licence we know and may use on a site with ads and paid plans, means not shown.

const clean = (v) => (typeof v === 'string' ? v.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : '');
const webAddress = (v) => { try { const u = new URL(clean(v)); return u.protocol === 'https:' && !u.username && !u.password ? u.href : null; } catch { return null; } };

// Only these: public domain, CC BY and CC BY-SA. NC forbids paid use, ND forbids shortening or resizing.
function readLicence(name, url) {
  const n = clean(name).toUpperCase().replace(/^CREATIVE COMMONS\b/, 'CC').replace(/ATTRIBUTION[- ]SHARE ?ALIKE/, 'BY-SA').replace(/ATTRIBUTION/, 'BY');
  const link = webAddress(url), u = link ? new URL(link) : null, path = u && /^(www\.)?creativecommons\.org$/.test(u.hostname) ? u.pathname.toLowerCase() : null;
  if (/^(CC0|CC ZERO)( 1\.0)?$/.test(n)) return !link || (path && path.startsWith('/publicdomain/zero/1.0')) ? { name: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/', credit: false } : null;
  const m = /^CC[ -]BY(-SA)?[ -](1\.0|2\.0|2\.5|3\.0|4\.0)$/.exec(n); if (!m) return null;
  const kind = m[1] ? 'by-sa' : 'by', home = `/licenses/${kind}/${m[2]}`;
  // The name and the link must say the same thing
  if (link && !(path && (path === home || path.startsWith(home + '/')))) return null;
  return { name: `CC ${kind.toUpperCase()} ${m[2]}`, url: link || `https://creativecommons.org${home}/`, credit: true };
}

const no = (reason) => ({ show: false, reason });
const isRecord = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const EATING = /\b(edib|inedib|eat|eaten|eating|cook|culinary|cuisine|delicac|delicious|tast[ey]|consum|food|safe\b|poison|toxic|deadly|lethal|fatal|psychoactive|hallucin|medicin)/i;

/** { show: true, text, source, licence, aboutEating } or { show: false, reason } */
function readDescription(v) {
  if (v == null || v === '') return no('nothing sent');
  if (!isRecord(v)) return no('no source or licence');
  const text = clean(v.value); if (!text) return no('no text');
  const source = webAddress(v.citation); if (!source) return no('no source');
  const licence = readLicence(v.license_name, v.license_url); if (!licence) return no('no usable licence');
  // Our own species record is the only place eating or poison claims may come from. The page must not show a text with this mark as it is.
  return { show: true, text, source, licence: { name: licence.name, url: licence.url }, aboutEating: EATING.test(text) };
}

/** One photo. { show: true, src, author, licence } or { show: false, reason } */
function readPhoto(v) {
  if (v == null || v === '') return no('nothing sent');
  if (!isRecord(v)) return no('no author or licence');
  const src = webAddress(v.value ?? v.url); if (!src) return no('no secure photo address');
  const licence = readLicence(v.license_name, v.license_url); if (!licence) return no('no usable licence');
  const author = clean(v.citation);
  if (licence.credit && (!author || /^(unknown|anonymous|n\/?a|none|null|undefined|-)$/i.test(author))) return no('no author');
  return { show: true, src, author: author || null, licence: { name: licence.name, url: licence.url } };
}

/** Which photo a match gets: ours when we have a guide page, else the service's own if we may show it, else none. */
function pickPhoto(guidePhoto, servicePhoto) {
  if (guidePhoto) return { from: 'guide', src: guidePhoto };
  const p = readPhoto(servicePhoto); return p.show ? { from: 'service', ...p } : { from: null, reason: p.reason };
}

module.exports = { readLicence, readDescription, readPhoto, pickPhoto };
