// Bot breakdown groups automated visitors by kind and ignores real browsers (Varun, Dec 20 2026).
const assert = require('node:assert');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
// Isolated DB (Doof #233/#236): unique temp file, never the default data/amushroom.db, never an inherited target.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orgt-test-'));
const dbFile = path.join(tmpDir, 't.db');
process.env.TURSO_DATABASE_URL = 'file:' + dbFile;
delete process.env.TURSO_AUTH_TOKEN;
const { after } = require('node:test');
after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
test('getBotBreakdown groups bots by kind', async () => {
  const db = require('../src/db.js'); await db.dbReady;
  const { createClient } = require('@libsql/client'); const c = createClient({ url: 'file:' + dbFile });
  const now = new Date().toISOString();
  for (const ua of ['Googlebot/2.1', 'Mozilla/5.0 Chrome/120 Safari', 'GPTBot/1.1', 'AhrefsBot/7.0', 'facebookexternalhit/1.1', 'HeadlessChrome/120', 'python-requests/2.31'])
    await c.execute({ sql: 'INSERT INTO analytics_events (event, ip, user_agent, created_at) VALUES (?,?,?,?)', args: ['page_view', '1.2.3.4', ua, now] });
  const r = await db.getBotBreakdown(7);
  assert.equal(r.total, 7); assert.equal(r.botEvents, 6);
  assert.deepEqual(r.kinds.map(k => k.kind).sort(), ['AI crawlers', 'Automated browsers', 'Link previews', 'SEO tools', 'Scripts and scanners', 'Search engines']);
  assert.ok(r.kinds.every(k => k.why && k.why.length > 20));
});
test('places leave out known bots and Meta is named', async () => {
  const db = require('../src/db.js'); await db.dbReady;
  const { createClient } = require('@libsql/client'); const c = createClient({ url: 'file:' + dbFile });
  await c.execute('DELETE FROM analytics_events');
  const meta = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 (compatible; meta-webindexer/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler))';
  const add = (ua, city, country) => c.execute({ sql: 'INSERT INTO analytics_events (event, ip, user_agent, city, country, created_at) VALUES (?,?,?,?,?,?)', args: ['guide_view', '5.6.7.8', ua, city, country, new Date().toISOString()] });
  for (let i = 0; i < 3; i++) await add(meta, 'Gallatin', 'US');
  await add('Mozilla/5.0 (iPhone) Safari/605', 'Varese', 'IT'); await add('Mozilla/5.0 (Windows NT 10.0) Chrome/159 Safari/537', 'Varese', 'IT');
  assert.deepEqual(await db.getGeoBreakdown(30), [{ country: 'IT', city: 'Varese', count: 2 }]);
  const k = (await db.getBotBreakdown(7)).kinds;
  assert.equal(k.length, 1); assert.equal(k[0].kind, 'AI crawlers'); assert.equal(k[0].top[0].name, 'meta-webindexer');
});
test('places: cities kept apart, unknown browsers kept, only bots gives nothing, ties in a fixed order, large tables quick', async () => {
  const db = require('../src/db.js'); await db.dbReady;
  const { createClient } = require('@libsql/client'); const c = createClient({ url: 'file:' + dbFile });
  await c.execute('DELETE FROM analytics_events');
  const row = (ua, city, country) => ({ sql: 'INSERT INTO analytics_events (event, ip, user_agent, city, country, created_at) VALUES (?,?,?,?,?,?)', args: ['guide_view', '5.6.7.8', ua, city, country, new Date().toISOString()] });
  const chrome = 'Mozilla/5.0 (Windows NT 10.0) Chrome/159 Safari/537';
  await c.batch([row('Googlebot/2.1', 'Mountain View', 'US')]);
  assert.deepEqual(await db.getGeoBreakdown(30), []);
  await c.batch([row(chrome, 'Boston', 'US'), row('SomeReader/1.0', 'Boston', 'US'), row(null, 'Austin', 'US'), row(chrome, null, 'US')]);
  const r = await db.getGeoBreakdown(30);
  assert.deepEqual(r[0], { country: 'US', city: 'Boston', count: 2 }); assert.equal(r.length, 3); assert.equal(r.reduce((n, p) => n + p.count, 0), 4);
  await c.execute('DELETE FROM analytics_events');
  await c.batch(Array.from({ length: 60 }, (_, i) => row(chrome, 'City ' + String(59 - i).padStart(2, '0'), 'US')));
  assert.deepEqual((await db.getGeoBreakdown(30)).map(p => p.city), Array.from({ length: 50 }, (_, i) => 'City ' + String(i).padStart(2, '0')));
  await c.batch(Array.from({ length: 20000 }, (_, i) => row(chrome + i % 400, 'Town ' + i % 300, 'US')));
  const t = Date.now(); await db.getGeoBreakdown(365); assert.ok(Date.now() - t < 1500, `took ${Date.now() - t} ms`);
});
