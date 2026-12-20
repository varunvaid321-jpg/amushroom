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
