const test = require('node:test'); const assert = require('node:assert');
const { decideGoogleLink } = require('../src/google-link');
const p = (email, o = {}) => ({ sub: 'new', email, emailVerified: true, ...o });
test('an existing account always wins', () => {
  for (const existing of [{ id: 1, google_sub: null }, { id: 1, google_sub: 'old' }])
    for (const email of ['a@gmail.com', 'a@work.example', 'a@other.example'])
      assert.equal(decideGoogleLink(existing, p(email)), 'refuse');
});
test('a new account only for a verified address', () => {
  assert.equal(decideGoogleLink(null, p('a@gmail.com')), 'create');
  assert.equal(decideGoogleLink(null, p('a@gmail.com', { emailVerified: false })), 'refuse');
});
