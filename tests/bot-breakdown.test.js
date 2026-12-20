// Bot breakdown groups automated visitors by kind and ignores real browsers (Varun, Dec 20 2026).
const assert = require('node:assert');
const { test } = require('node:test');
const fs = require('node:fs');
test('getBotBreakdown groups bots by kind', async () => {
  fs.rmSync('data/amushroom.db', { force: true }); fs.mkdirSync('data', { recursive: true });
  const db = require('../src/db.js'); await db.dbReady;
  const { createClient } = require('@libsql/client'); const c = createClient({ url: 'file:data/amushroom.db' });
  const now = new Date().toISOString();
  for (const ua of ['Googlebot/2.1', 'Mozilla/5.0 Chrome/120 Safari', 'GPTBot/1.1', 'AhrefsBot/7.0', 'facebookexternalhit/1.1', 'HeadlessChrome/120', 'python-requests/2.31'])
    await c.execute({ sql: 'INSERT INTO analytics_events (event, ip, user_agent, created_at) VALUES (?,?,?,?)', args: ['page_view', '1.2.3.4', ua, now] });
  const r = await db.getBotBreakdown(7);
  assert.equal(r.total, 7); assert.equal(r.botEvents, 6);
  assert.deepEqual(r.kinds.map(k => k.kind).sort(), ['AI crawlers', 'Automated browsers', 'Link previews', 'SEO tools', 'Scripts and scanners', 'Search engines']);
  assert.ok(r.kinds.every(k => k.why && k.why.length > 20));
});
