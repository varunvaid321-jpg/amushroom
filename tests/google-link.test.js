const test = require('node:test'); const assert = require('node:assert');
process.env.TURSO_DATABASE_URL = 'file::memory:';
const { decideGoogleLink } = require('../src/google-link');
const p = (email, o = {}) => ({ sub: 'new', email, emailVerified: true, hostedDomain: '', ...o });
test('who a Google sign-in may use', () => {
  const plain = { id: 1, google_sub: null };
  assert.equal(decideGoogleLink(null, p('a@gmail.com')), 'create');
  assert.equal(decideGoogleLink(null, p('a@gmail.com', { emailVerified: false })), 'refuse');
  assert.equal(decideGoogleLink(plain, p('a@gmail.com')), 'link');
  assert.equal(decideGoogleLink(plain, p('a@GoogleMail.com')), 'link');
  assert.equal(decideGoogleLink(plain, p('a@work.example', { hostedDomain: 'work.example' })), 'link');
  assert.equal(decideGoogleLink(plain, p('a@other.example')), 'refuse');
  assert.equal(decideGoogleLink(plain, p('a@gmail.com.evil.example')), 'refuse');
  assert.equal(decideGoogleLink(plain, p('a@gmail.com', { emailVerified: false })), 'refuse');
  assert.equal(decideGoogleLink({ id: 1, google_sub: 'old' }, p('a@gmail.com')), 'refuse');
});
test('a linked identity is never replaced in the database', async () => {
  const db = require('../src/db');
  await db.dbReady;
  await db.createUser({ email: 'a@work.example', name: 'A', passwordHash: 'h', passwordSalt: 's', googleSub: null, emailVerified: false });
  const user = await db.findUserAuthByEmail('a@work.example');
  await db.attachGoogleIdentity({ userId: user.id, googleSub: 'first', emailVerified: true });
  await db.attachGoogleIdentity({ userId: user.id, googleSub: 'second', emailVerified: true });
  assert.equal((await db.findUserAuthByGoogleSub('first')).id, user.id);
  assert.equal(await db.findUserAuthByGoogleSub('second'), null);
});
