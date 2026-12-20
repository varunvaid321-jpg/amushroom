// In-app account deletion (App Store 5.1.1(v), Google Play): removes the user, sessions, scans,
// photos, matches, feedback and reset tokens; anonymizes audit log; leaves other users intact.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const os = require('os'); const fs = require('fs');
const dbFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'orgt-del-')), 't.db');
process.env.TURSO_DATABASE_URL = 'file:' + dbFile;
delete process.env.TURSO_AUTH_TOKEN;
const db = require('../src/db.js');
const { createClient } = require('@libsql/client');

test('deleteUserAccount removes all of the user\'s data and nothing else', async () => {
  await db.dbReady;
  const mk = (email) => db.createUser({ email, name: 'N', passwordHash: 'x', passwordSalt: 'y', emailVerified: true });
  const gone = await mk('leaving.user@gmail.com'), stay = await mk('staying.user@gmail.com');
  const gid = gone.id ?? gone, sid = stay.id ?? stay;
  const photo = Buffer.from('fake-jpeg').toString('base64');
  for (const uid of [gid, sid]) {
    await db.createSession({ sessionId: 'sess-' + uid, userId: uid, expiresAt: '2099-01-01', ip: '9.9.9.9', userAgent: 'x' });
    await db.createUploadRecord({ userId: uid, sessionId: 'sess-' + uid, images: [photo], imageMeta: [{}], photoRoles: ['cap'],
      matches: [{ scientificName: 'Amanita muscaria', commonName: 'Fly agaric', score: 0.9 }], consistencyCheck: null });
    await db.insertFeedback({ userId: uid, email: 'x@gmail.com', name: 'N', message: 'hi', alsoEmail: false, ip: '9.9.9.9' });
    await db.createPasswordResetToken({ userId: uid, token: 'tok-' + uid, expiresAt: '2099-01-01' });
    await db.writeAuditLog({ eventType: 'login', userId: uid, userEmail: 'leaving.user@gmail.com', details: { email: 'leaving.user@gmail.com' } });
  }
  await db.addNewsletterSubscriber('leaving.user@gmail.com', 'N', 'CA');

  await db.deleteUserAccount(gid);

  const c = createClient({ url: 'file:' + dbFile });
  const count = async (sql, args) => Number((await c.execute({ sql, args })).rows[0].n);
  assert.equal(await count('SELECT COUNT(*) n FROM users WHERE id = ?', [gid]), 0);
  for (const t of ['sessions', 'upload_batches', 'feedback', 'password_reset_tokens']) {
    assert.equal(await count(`SELECT COUNT(*) n FROM ${t} WHERE user_id = ?`, [gid]), 0, t + ' left behind');
    assert.ok(await count(`SELECT COUNT(*) n FROM ${t} WHERE user_id = ?`, [sid]) > 0, t + ' of other user removed');
  }
  assert.equal(await count('SELECT COUNT(*) n FROM upload_images WHERE batch_id NOT IN (SELECT id FROM upload_batches)', []), 0, 'orphan photos');
  assert.equal(await count('SELECT COUNT(*) n FROM identification_matches WHERE batch_id NOT IN (SELECT id FROM upload_batches)', []), 0, 'orphan matches');
  assert.equal(await count("SELECT COUNT(*) n FROM audit_log WHERE user_id = ? AND user_email LIKE '%leaving%'", [gid]), 0, 'email in audit log');
  assert.equal(await count("SELECT COUNT(*) n FROM audit_log WHERE user_id = ? AND event_type = 'account_deleted'", [gid]), 1);
  assert.equal(await count("SELECT COUNT(*) n FROM newsletter_subscribers WHERE email = ? AND unsubscribed_at IS NULL", ['leaving.user@gmail.com']), 0);
});
