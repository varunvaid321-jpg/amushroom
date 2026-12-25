// Made-up answers only, in the form of the ID service's handbook. No request is made.
const test = require('node:test'), assert = require('node:assert/strict');
const { readLicence, readDescription, readPhoto, pickPhoto, textKey } = require('../src/source-fields');
const SA = { license_name: 'CC BY-SA 4.0', license_url: 'https://creativecommons.org/licenses/by-sa/4.0/' };
const D = { value: 'A tall mushroom with a scaly cap. It is a choice table mushroom.', citation: 'https://en.wikipedia.org/wiki/Example_mushroom', ...SA };
const HOST = 'https://mushroom-id.ams3.cdn.digitaloceanspaces.com';
const P = { value: `${HOST}/images/a.jpg`, citation: 'Ana Example', ...SA };
const review = (text, excerpt) => ({ [textKey(text)]: { excerpt, by: 'Reviewer', date: '2026-12-24' } });

test('no description is shown until that exact text is reviewed', () => {
  for (const t of [D.value, 'The cap is red.', 'a choice table mushroom', 'harmless to humans', 'causes gastrointestinal distress', 'can be enjoyed raw', 'manages to kill people', 'It is edible.', 'deadly poisonous']) assert.deepEqual(readDescription({ ...D, value: t }), { show: false, reason: 'not reviewed', key: textKey(t) }, t);
  const r = review(D.value, 'A tall mushroom with a scaly cap.');
  assert.equal(readDescription(D, r).show, true);
  assert.equal(readDescription({ ...D, value: D.value + ' Eat it.' }, r).reason, 'not reviewed');
});
test('a reviewed excerpt carries title, authors, source, licence and what we changed', () => {
  const r = readDescription(D, review(D.value, 'A tall mushroom with a scaly cap.'));
  assert.deepEqual(r, { show: true, text: 'A tall mushroom with a scaly cap.', credit: { title: 'Example mushroom', author: 'Wikipedia contributors', source: D.citation, licence: { name: 'CC BY-SA 4.0', url: SA.license_url }, changes: 'Shortened by Orangutany' } });
  assert.equal(readDescription(D, review(D.value, D.value)).credit.changes, null);
});
test('a review must be complete and the excerpt must be in the text', () => {
  for (const x of [{ excerpt: 'Not in it', by: 'R', date: 'd' }, { excerpt: '', by: 'R', date: 'd' }, { excerpt: 'A tall mushroom', by: '', date: 'd' }, { excerpt: 'A tall mushroom', by: 'R' }]) assert.equal(readDescription(D, { [textKey(D.value)]: x }).reason, 'review is not complete');
});
test('a reviewed text still needs a source and licence', () => {
  const r = review(D.value, D.value);
  for (const [v, why] of [[null, 'nothing sent'], [undefined, 'nothing sent'], ['', 'nothing sent'], ['plain text', 'no source or licence'], [['a'], 'no source or licence'], [42, 'no source or licence'], [{}, 'no text'], [{ ...D, value: '  ' }, 'no text'], [{ ...D, value: { en: 'x' } }, 'no text'],
    ...['', 'Wikipedia', 'javascript:alert(1)', 'https://localhost/wiki/A', 'https://127.0.0.1/wiki/A', 'https://blog.example/wiki/A', 'https://en.wikipedia.org.evil.example/wiki/A', 'https://evilwikipedia.org/wiki/A', 'http://en.wikipedia.org/wiki/A', 'https://en.wikipedia.org/', 'https://en.wikipedia.org/wiki/User:Someone', 'https://en.wikipedia.org:8443/wiki/A', 'https://en.wikipedia.org/wiki/%E0%A4%A'].map((citation) => [{ ...D, citation }, 'no source we know']),
    [{ ...D, license_name: '' }, 'no usable licence'], [{ ...D, license_url: 'javascript:alert(1)' }, 'no usable licence']]) assert.deepEqual(readDescription(v, r), { show: false, reason: why }, JSON.stringify(v));
});
test('licences we may use, always with the standard link', () => {
  for (const [n, u, name, link] of [['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0', 'by/4.0'], ['CC-BY-SA-3.0', undefined, 'CC BY-SA 3.0', 'by-sa/3.0'], ['cc by-sa 2.5', null, 'CC BY-SA 2.5', 'by-sa/2.5'], ['CC BY 2.0', '', 'CC BY 2.0', 'by/2.0'], ['CC BY 2.0', 'http://creativecommons.org/licenses/by/2.0', 'CC BY 2.0', 'by/2.0'], ['CC BY-SA 3.0', 'https://www.creativecommons.org/licenses/by-sa/3.0/deed.en', 'CC BY-SA 3.0', 'by-sa/3.0'], ['CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/legalcode', 'CC BY-SA 4.0', 'by-sa/4.0'], ['Creative Commons Attribution-ShareAlike 4.0', undefined, 'CC BY-SA 4.0', 'by-sa/4.0']]) { const l = readLicence(n, u); assert.equal(l?.name, name, `${n} ${u}`); assert.equal(l.url, `https://creativecommons.org/licenses/${link}/`); }
  assert.equal(readLicence('CC0', 'http://creativecommons.org/publicdomain/zero/1.0/').url, 'https://creativecommons.org/publicdomain/zero/1.0/');
});
test('unknown licences, and links that are wrong or do not agree, are refused', () => {
  for (const n of ['CC BY-NC 4.0', 'CC BY-NC-SA 4.0', 'CC BY-ND 4.0', 'CC BY', 'CC BY 9.0', 'All rights reserved', 'GFDL', '', null, {}]) assert.equal(readLicence(n), null, String(n));
  for (const u of ['http://creativecommons.org/licenses/by-nc/4.0/', 'https://creativecommons.org/licenses/by-nc-sa/4.0/', 'javascript:alert(1)', 'https://creativecommons.org/licenses/by-sa/4.0/evil', 'https://creativecommons.org/licenses/by-sa/4.0/deed.en/x', 'https://creativecommons.org/licenses/by-sa/4.0/?a=b', 'https://creativecommons.org/licenses/by-sa/4.0/../../by-nc/4.0/', 'https://creativecommons.org/licenses/by-sa/3.0/', 'https://creativecommons.org/licenses/by/4.0/', 'https://creativecommons.org.evil.example/licenses/by-sa/4.0/', 'https://a:b@creativecommons.org/licenses/by-sa/4.0/', 'https://creativecommons.org:444/licenses/by-sa/4.0/', '//creativecommons.org/licenses/by-sa/4.0/', 'https://img.example/licence', 'licence', 42, {}, []]) assert.equal(readLicence('CC BY-SA 4.0', u), null, JSON.stringify(u));
  assert.equal(readLicence('CC0', 'https://creativecommons.org/licenses/by/4.0/'), null);
});
test('a photo needs the known host, an author and a licence', () => {
  assert.deepEqual(readPhoto(P), { show: true, src: P.value, author: 'Ana Example', licence: { name: 'CC BY-SA 4.0', url: SA.license_url } });
  assert.equal(readPhoto({ url: P.value, citation: 'Ana', ...SA }).src, P.value);
  assert.equal(readPhoto({ value: P.value, license_name: 'CC0' }).author, null);
  for (const value of ['https://localhost/a.jpg', 'https://127.0.0.1/a.jpg', 'https://[::1]/a.jpg', 'https://10.0.0.1/a.jpg', 'https://img.example/a.jpg', 'https://other.ams3.cdn.digitaloceanspaces.com/a.jpg', `${HOST}.evil.example/a.jpg`, `${HOST}:8443/a.jpg`, HOST.replace('https', 'http') + '/a.jpg', HOST.replace('//', '//me:pw@') + '/a.jpg', `${HOST}/go?to=https://img.example/a.jpg`, `${HOST}/a.svg`, 'data:image/png;base64,AA', '', 42, {}]) assert.deepEqual(readPhoto({ ...P, value }), { show: false, reason: 'not a photo address we know' }, JSON.stringify(value));
  for (const [v, why] of [[null, 'nothing sent'], [P.value, 'no author or licence'], [[P], 'no author or licence'], [{ ...P, citation: '' }, 'no author'], [{ ...P, citation: 'Unknown' }, 'no author'], [{ ...P, license_url: 'http://creativecommons.org/licenses/by-nc/4.0/' }, 'no usable licence'], [{ ...P, license_name: undefined }, 'no usable licence']]) assert.deepEqual(readPhoto(v), { show: false, reason: why }, JSON.stringify(v));
});
test('our own photo comes first; no rights, no photo', () => {
  assert.deepEqual(pickPhoto('https://guide.example/x.jpg', P), { from: 'guide', src: 'https://guide.example/x.jpg' });
  assert.equal(pickPhoto(null, P).author, 'Ana Example'); assert.deepEqual(pickPhoto('', { ...P, citation: null }), { from: null, reason: 'no author' });
});
test('reading never changes the answer', () => { const a = JSON.stringify([D, P]); const d = Object.freeze({ ...D }), p = Object.freeze({ ...P }); readDescription(d); readPhoto(p); assert.equal(JSON.stringify([d, p]), a); });
