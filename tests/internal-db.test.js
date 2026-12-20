// Admin numbers must count real users only (no owner, family, staff or test accounts, or their IPs).
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const os = require('os'); const fs = require('fs');
const dbFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'orgt-')), 't.db');
process.env.ADMIN_EMAILS = 'boss@gmail.com';
process.env.TURSO_DATABASE_URL = 'file:' + dbFile;
delete process.env.TURSO_AUTH_TOKEN;
const db = require('../src/db.js');
test('admin stats exclude internal accounts and their IPs', async () => {
  await db.dbReady;
  const now = new Date().toISOString();
  const mk = (email) => db.createUser({ email, name: email, passwordHash: 'x', passwordSalt: 'y', emailVerified: true });
  const boss = await mk('boss@gmail.com'), puja = await mk('puja@orangutany.com'), tst = await mk('test@example.com'), real = await mk('jane@gmail.com');
  const id = (u) => u.id ?? u;
  await db.createSession({ sessionId: 's1', userId: id(boss), expiresAt: '2099-01-01', ip: '1.1.1.1', userAgent: 'Chrome' });
  await db.trackEvent({ event: 'page_view', userId: id(boss), metadata: { page: '/' }, ip: '1.1.1.1', userAgent: 'Chrome' });
  await db.trackEvent({ event: 'page_view', userId: null, metadata: { page: '/' }, ip: '1.1.1.1', userAgent: 'Chrome' }); // owner logged out
  await db.trackEvent({ event: 'page_view', userId: id(puja), metadata: { page: '/' }, ip: '2.2.2.2', userAgent: 'Chrome' });
  await db.trackEvent({ event: 'page_view', userId: id(tst), metadata: { page: '/' }, ip: '3.3.3.3', userAgent: 'Chrome' });
  await db.trackEvent({ event: 'page_view', userId: id(real), metadata: { page: '/' }, ip: '9.9.9.9', userAgent: 'Chrome' });
  await db.trackEvent({ event: 'page_view', userId: null, metadata: { page: '/' }, ip: '8.8.8.8', userAgent: 'Chrome' });
  await db.refreshInternal(true);
  const s = await db.getAnalyticsSummary();
  assert.equal(s.totalUsers, 1);
  assert.equal(s.uniqueVisitors7d, 2);
  const f = await db.getEventFunnel(30);
  assert.equal(f.pageViews, 2);
  const users = await db.listAllUsers(100);
  assert.deepEqual(users.map(u => u.email), ['jane@gmail.com']);
  const recent = await db.getRecentEvents(50);
  assert.deepEqual(recent.map(r => r.ip).sort(), ['8.8.8.8', '9.9.9.9']);
  const v = await db.getVisitorBreakdown(30);
  assert.deepEqual(v.map(r => r.ip).sort(), ['8.8.8.8', '9.9.9.9']);
});
