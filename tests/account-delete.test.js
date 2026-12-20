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

// Handler guarantees (Doof review #79/#80/#73), checked against the handler source.
test('delete handler: literal true only, and never deletes when a subscription cannot be cancelled', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'server.js'), 'utf8');
  const h = src.slice(src.indexOf('async function handleDeleteAccount'), src.indexOf('async function', src.indexOf('async function handleDeleteAccount') + 10));
  assert.match(h, /body\.confirm !== true/);
  assert.doesNotMatch(h, /Proceed with deletion anyway/);
  const del = h.indexOf('await deleteUserAccount');
  assert.ok(h.indexOf('subscriptions.cancel') > 0 && h.indexOf('subscriptions.cancel') < del, 'cancel before delete');
  assert.ok((h.slice(0, del).match(/return;/g) || []).length >= 4, 'error paths return before deleting');
  assert.match(h, /if \(!stripe\)[\s\S]{0,200}503/);
  assert.match(h, /502/);
  assert.match(h, /tier === 'pro' && !customerId[\s\S]{0,120}409/, 'monthly Pro without billing reference is blocked');
  assert.match(h, /subscriptions\.list\(\{ customer: customerId/, 'checks every subscription of the customer');
  assert.doesNotMatch(h, /resource_missing/, 'a missing subscription is not treated as safe');
  assert.match(h, /if \(subs\.has_more\) throw/, 'incomplete list blocks before any cancel');
  assert.match(h, /after\.has_more \|\|/, 'incomplete re-check blocks deletion');
});
test('checkout rejects unknown or unavailable plans', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'server.js'), 'utf8');
  const h = src.slice(src.indexOf('async function handleStripeCheckout'), src.indexOf('async function', src.indexOf('async function handleStripeCheckout') + 10));
  assert.match(h, /plan !== 'monthly' && plan !== 'lifetime'[\s\S]{0,80}400/);
  assert.match(h, /plan === 'lifetime' && !STRIPE_LIFETIME_PRICE_ID[\s\S]{0,80}503/);
  assert.doesNotMatch(h, /body\.plan === undefined \? 'monthly'|body\.plan \|\| 'monthly'/, 'no default plan');
});
