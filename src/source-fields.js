'use strict';
// The ID service sends a description and a photo as small records: { value, citation, license_name, license_url }.
// This file decides if we may show one, and with which credit. Not used by the scan page yet: wiring it in needs its own review.
// It only reads what it is given: it never opens an address. Anything unclear is not shown.
const { createHash } = require('crypto');

const clean = (v) => (typeof v === 'string' ? v.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : '');
const given = (v) => v != null && !(typeof v === 'string' && v.trim() === '');
const no = (reason) => ({ show: false, reason });
const isRecord = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// The only photo host we have seen in the service's own published example answer. A new host needs a review first.
const PHOTO_HOSTS = new Set(['mushroom-id.ams3.cdn.digitaloceanspaces.com']);
// Text sources whose authors and licence we know how to credit
const WIKIPEDIA = /^[a-z]{2,3}(-[a-z]+)*\.wikipedia\.org$/;

/** A plain https address without login, port or fragment tricks, else null */
function webAddress(v) {
  if (typeof v !== 'string') return null;
  try { const u = new URL(v.trim()); return u.protocol === 'https:' && !u.username && !u.password && !u.port ? u : null; } catch { return null; }
}

// "by/4.0", "by-sa/3.0" or "zero/1.0" from a Creative Commons address (http or https), else null
function licenceFromLink(v) {
  if (typeof v !== 'string') return null;
  const m = /^https?:\/\/(?:www\.)?creativecommons\.org\/(?:licenses\/(by|by-sa)\/(1\.0|2\.0|2\.5|3\.0|4\.0)|publicdomain\/(zero)\/(1\.0))(?:\/(?:deed(?:\.[a-z]{2}(?:[-_][a-z]+)?)?|legalcode(?:\.[a-z]{2}(?:[-_][a-z]+)?)?)?)?$/i.exec(v.trim());
  return m ? `${m[1] || m[3]}/${m[2] || m[4]}`.toLowerCase() : null;
}

function licenceFromName(v) {
  const n = clean(v).toUpperCase().replace(/^CREATIVE COMMONS\b/, 'CC').replace(/ATTRIBUTION[- ]SHARE ?ALIKE/, 'BY-SA').replace(/ATTRIBUTION/, 'BY');
  if (/^(CC0|CC ZERO)( 1\.0)?$/.test(n)) return 'zero/1.0';
  const m = /^CC[ -]BY(-SA)?[ -](1\.0|2\.0|2\.5|3\.0|4\.0)$/.exec(n);
  return m ? `${m[1] ? 'by-sa' : 'by'}/${m[2]}` : null;
}

/**
 * Only public domain (CC0), CC BY and CC BY-SA. NC forbids paid use, ND forbids shortening or resizing.
 * The name must be one we know. A link that was sent must be a real Creative Commons address for that same licence.
 */
function readLicence(name, url) {
  const id = licenceFromName(name); if (!id) return null;
  if (given(url) && licenceFromLink(url) !== id) return null;
  const [kind, version] = id.split('/');
  return kind === 'zero'
    ? { name: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/', credit: false }
    : { name: `CC ${kind.toUpperCase()} ${version}`, url: `https://creativecommons.org/licenses/${kind}/${version}/`, credit: true };
}

/** The key of a text in the reviewed list: any change in the text gives another key */
const textKey = (text) => createHash('sha256').update(clean(text)).digest('hex');

/**
 * A description is shown only when a person has reviewed that exact text and chosen the part to show.
 * `reviewed` maps textKey(text) to { excerpt, by, date }. It is empty today, so nothing is shown.
 * No list of words can tell if a text gives eating or poison advice, so we do not try.
 */
function readDescription(v, reviewed = {}) {
  if (!given(v)) return no('nothing sent');
  if (!isRecord(v)) return no('no source or licence');
  const text = clean(v.value); if (!text) return no('no text');
  const u = webAddress(v.citation), title = u && WIKIPEDIA.test(u.hostname) && /^\/wiki\/([^/:]+)$/.exec(u.pathname);
  if (!title) return no('no source we know');
  let page; try { page = decodeURIComponent(title[1]).replace(/_/g, ' '); } catch { return no('no source we know'); }
  const licence = readLicence(v.license_name, v.license_url); if (!licence) return no('no usable licence');
  const key = textKey(text), ok = Object.hasOwn(reviewed, key) ? reviewed[key] : null;
  if (!ok) return { ...no('not reviewed'), key };
  const excerpt = clean(ok.excerpt);
  if (!excerpt || !text.includes(excerpt) || !clean(ok.by) || !clean(ok.date)) return { ...no('review is not complete'), key };
  return {
    show: true, text: excerpt,
    credit: { title: page, author: 'Wikipedia contributors', source: u.origin + u.pathname, licence: { name: licence.name, url: licence.url }, changes: excerpt === text ? null : 'Shortened by Orangutany' },
  };
}

/** One photo. { show: true, src, author, licence } or { show: false, reason } */
function readPhoto(v) {
  if (!given(v)) return no('nothing sent');
  if (!isRecord(v)) return no('no author or licence');
  const u = webAddress(v.value ?? v.url); if (!u || !PHOTO_HOSTS.has(u.hostname) || !/\.(jpe?g|png|webp)$/i.test(u.pathname)) return no('not a photo address we know');
  const licence = readLicence(v.license_name, v.license_url); if (!licence) return no('no usable licence');
  const author = clean(v.citation);
  if (licence.credit && (!author || /^(unknown|anonymous|n\/?a|none|null|undefined|-)$/i.test(author))) return no('no author');
  return { show: true, src: u.origin + u.pathname, author: author || null, licence: { name: licence.name, url: licence.url } };
}

/** Which photo a match gets: ours when we have a guide page, else the service's own if we may show it, else none. */
function pickPhoto(guidePhoto, servicePhoto) {
  if (guidePhoto) return { from: 'guide', src: guidePhoto };
  const p = readPhoto(servicePhoto); return p.show ? { from: 'service', ...p } : { from: null, reason: p.reason };
}

module.exports = { readLicence, readDescription, readPhoto, pickPhoto, textKey };
