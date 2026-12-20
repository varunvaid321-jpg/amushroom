// Scan photos are private (Doof review #99): blob lookups return the owner so the server can
// refuse anonymous visitors and other accounts; responses are never publicly cacheable.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const os = require('os'); const fs = require('fs');
const dbFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'orgt-img-')), 't.db');
process.env.TURSO_DATABASE_URL = 'file:' + dbFile;
delete process.env.TURSO_AUTH_TOKEN;
const db = require('../src/db.js');
const { createClient } = require('@libsql/client');

test('image lookups carry the owner id', async () => {
  await db.dbReady;
  const u = await db.createUser({ email: 'owner.user@gmail.com', name: 'N', passwordHash: 'x', passwordSalt: 'y', emailVerified: true });
  const uid = u.id ?? u;
  await db.createSession({ sessionId: 'sess-img', userId: uid, expiresAt: '2099-01-01', ip: '9.9.9.9', userAgent: 'x' });
  await db.createUploadRecord({ userId: uid, sessionId: 'sess-img', images: [Buffer.from('fake-jpeg').toString('base64')], imageMeta: [{}], photoRoles: ['cap'],
    matches: [{ scientificName: 'Amanita muscaria', commonName: 'Fly agaric', score: 0.9 }], consistencyCheck: null });
  const c = createClient({ url: 'file:' + dbFile });
  const img = (await c.execute('SELECT id, batch_id FROM upload_images LIMIT 1')).rows[0];
  const a = await db.getImageBlob(img.id), b = await db.getCoverImageBlob(img.batch_id);
  assert.equal(Number(a.owner_id), Number(uid));
  assert.equal(Number(b.owner_id), Number(uid));
});

test('server never serves photos publicly cacheable and checks ownership first', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.doesNotMatch(src, /public, max-age=86400' \}\);\s*res\.end\((blob|imgBlob)\)/);
  for (const get of ['getCoverImageBlob(batchId)', 'getImageBlob(imageId)']) {
    const i = src.indexOf(get);
    assert.match(src.slice(i, i + 250), /canViewUserImage\(req, row\)/, get + ' must check owner');
  }
  const f = src.slice(src.indexOf('async function canViewUserImage'), src.indexOf('async function handleDeleteAccount'));
  assert.match(f, /if \(!auth\?\.user\) return false/);
  assert.match(f, /row\.owner_id != null && Number\(row\.owner_id\) === Number\(auth\.user\.id\)/);
});
