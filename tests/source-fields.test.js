// Made-up answers only, in the form of the ID service's handbook. No request is made.
const test = require('node:test'), assert = require('node:assert/strict');
const { readLicence, readDescription, readPhoto, pickPhoto } = require('../src/source-fields');
const SA = { license_name: 'CC BY-SA 4.0', license_url: 'https://creativecommons.org/licenses/by-sa/4.0/' };
const D = { value: 'A tall mushroom with a scaly cap.', citation: 'https://en.wikipedia.org/wiki/Example', ...SA };
const P = { value: 'https://img.example/a.jpg', citation: 'Ana Example', ...SA };

test('a description with source and licence is read whole', () => assert.deepEqual(readDescription(D), { show: true, text: D.value, source: D.citation, licence: { name: 'CC BY-SA 4.0', url: SA.license_url }, aboutEating: false }));
test('a description without text, source or licence is not shown', () => {
  for (const [v, why] of [[null, 'nothing sent'], [undefined, 'nothing sent'], ['', 'nothing sent'], ['plain text', 'no source or licence'], [['a'], 'no source or licence'], [42, 'no source or licence'], [{}, 'no text'], [{ ...D, value: '  ' }, 'no text'], [{ ...D, value: { en: 'x' } }, 'no text'], [{ ...D, citation: '' }, 'no source'], [{ ...D, citation: 'Wikipedia' }, 'no source'], [{ ...D, citation: 'javascript:alert(1)' }, 'no source'], [{ ...D, license_name: '' }, 'no usable licence'], [{ ...D, license_name: null, license_url: null }, 'no usable licence']])
    assert.deepEqual(readDescription(v), { show: false, reason: why }, JSON.stringify(v));
});
test('html in a text is removed', () => assert.equal(readDescription({ ...D, value: '<b>Cap</b> <img src=x onerror=alert(1)> red' }).text, 'Cap red'));
test('texts about eating or poison are marked', () => {
  for (const t of ['It is edible.', 'Widely eaten in Europe', 'a choice, tasty mushroom', 'INEDIBLE', 'deadly poisonous', 'used in cooking', 'considered safe', 'medicinal use']) assert.equal(readDescription({ ...D, value: t }).aboutEating, true, t);
  for (const t of ['The cap is red with white warts.', 'Grows on dead wood in autumn.', 'Beaten flat by rain']) assert.equal(readDescription({ ...D, value: t }).aboutEating, false, t);
});
test('licences: only public domain, BY and BY-SA', () => {
  for (const [n, u, want] of [['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0'], ['CC-BY-SA-3.0', undefined, 'CC BY-SA 3.0'], ['cc by-sa 2.5', null, 'CC BY-SA 2.5'], ['CC BY 2.0', 'https://creativecommons.org/licenses/by/2.0', 'CC BY 2.0'], ['CC BY-SA 3.0', 'https://creativecommons.org/licenses/by-sa/3.0/deed.en', 'CC BY-SA 3.0'], ['CC0', undefined, 'CC0 1.0'], ['Creative Commons Attribution-ShareAlike 4.0', undefined, 'CC BY-SA 4.0']]) assert.equal(readLicence(n, u)?.name, want, n);
  for (const [n, u] of [['CC BY-NC 4.0'], ['CC BY-NC-SA 4.0'], ['CC BY-ND 4.0'], ['CC BY'], ['CC BY 9.0'], ['All rights reserved'], ['GFDL'], [''], [null], [{}],
    ['CC BY 4.0', 'https://creativecommons.org/licenses/by-nc/4.0/'], ['CC BY 4.0', 'https://creativecommons.org/licenses/by/3.0/'], ['CC BY 4.0', 'https://creativecommons.org.evil.example/licenses/by/4.0/'], ['CC BY 4.0', 'https://img.example/licence'], ['CC0', 'https://creativecommons.org/licenses/by/4.0/']]) assert.equal(readLicence(n, u), null, `${n} ${u}`);
});
test('a photo needs a secure address, an author and a licence', () => {
  assert.deepEqual(readPhoto(P), { show: true, src: P.value, author: 'Ana Example', licence: { name: 'CC BY-SA 4.0', url: SA.license_url } });
  assert.equal(readPhoto({ url: P.value, citation: 'Ana', ...SA }).src, P.value);
  assert.equal(readPhoto({ value: P.value, license_name: 'CC0' }).author, null);
  for (const [v, why] of [[null, 'nothing sent'], [P.value, 'no author or licence'], [[P], 'no author or licence'], [{ ...P, value: 'http://img.example/a.jpg' }, 'no secure photo address'], [{ ...P, value: 'data:image/png;base64,AA' }, 'no secure photo address'], [{ ...P, value: 'https://me:pw@img.example/a.jpg' }, 'no secure photo address'], [{ ...P, citation: '' }, 'no author'], [{ ...P, citation: 'Unknown' }, 'no author'], [{ ...P, license_name: 'CC BY-NC 4.0', license_url: 'https://creativecommons.org/licenses/by-nc/4.0/' }, 'no usable licence'], [{ ...P, license_name: undefined }, 'no usable licence']]) assert.deepEqual(readPhoto(v), { show: false, reason: why }, JSON.stringify(v));
});
test('our own photo comes first; no rights, no photo', () => {
  assert.deepEqual(pickPhoto('https://guide.example/x.jpg', P), { from: 'guide', src: 'https://guide.example/x.jpg' });
  assert.equal(pickPhoto(null, P).author, 'Ana Example'); assert.deepEqual(pickPhoto('', { ...P, citation: null }), { from: null, reason: 'no author' });
});
test('reading never changes the answer', () => { const a = JSON.stringify([D, P]); const d = Object.freeze({ ...D }), p = Object.freeze({ ...P }); readDescription(d); readPhoto(p); assert.equal(JSON.stringify([d, p]), a); });
