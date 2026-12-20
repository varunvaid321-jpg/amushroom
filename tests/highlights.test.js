// Admin "Good news this week" uses real people only and reports growth (Varun, Dec 20 2026).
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
test('getHighlights reports growth, new countries and skips bots', async () => {
  const db = require('../src/db.js'); await db.dbReady;
  const { createClient } = require('@libsql/client'); const c = createClient({ url: 'file:' + dbFile });
  const at = (d) => new Date(Date.now() - d * 864e5).toISOString();
  const ua = 'Mozilla/5.0 Chrome/120 Safari';
  const add = (event, ip, country, d, agent = ua, meta = null) => c.execute({ sql: 'INSERT INTO analytics_events (event, ip, country, user_agent, metadata, created_at) VALUES (?,?,?,?,?,?)', args: [event, ip, country, agent, meta, at(d)] });
  await add('page_view', '1.1.1.1', 'Canada', 10);
  for (const [ip, ctry] of [['2.2.2.2', 'Canada'], ['3.3.3.3', 'Japan'], ['4.4.4.4', 'Brazil']]) await add('page_view', ip, ctry, 1);
  await add('scan', '3.3.3.3', 'Japan', 1);
  for (let i = 0; i < 3; i++) await add('guide_view', '3.3.3.3', 'Japan', 1, ua, JSON.stringify({ page: '/mushrooms/amanita-phalloides' }));
  await add('page_view', '9.9.9.9', 'Kenya', 1, 'Googlebot/2.1');
  const r = await db.getHighlights();
  const text = r.items.map(i => i.text).join(' | ');
  assert.match(text, /Visitors up 200%/);
  assert.match(text, /2 new countries this week: (Japan, Brazil|Brazil, Japan)/);
  assert.doesNotMatch(text, /Kenya/);
  assert.match(text, /amanita-phalloides \(3 views\)/);
  assert.match(text, /1 mushroom scan this week|Scans up/);
});
