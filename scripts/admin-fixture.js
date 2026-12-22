// Made-up visits shaped like real traffic (a few people, one crawler, four short bursts), run through the
// real counting code. Prints { days: report } as JSON. No real visitor data. Usage: node scripts/admin-fixture.js
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orgt-fixture-')); const file = 'file:' + path.join(dir, 't.db');
process.env.TURSO_DATABASE_URL = file; delete process.env.TURSO_AUTH_TOKEN;
const PHONE = 'Mozilla/5.0 (Linux; Android 10; K) Chrome/159.0.0.0 Mobile Safari/537.36', IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) Version/27.3 Safari/604.1', WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/159.0.0.0 Safari/537.36', MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/145.0.0.0 Safari/537.36';
const META = WIN + ' (compatible; meta-webindexer/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler))';
const CITIES = [['IT', 'Varese', 45.8, 8.8], ['US', 'Providence', 41.8, -71.4], ['US', 'Charlotte', 35.2, -80.8], ['NZ', 'Auckland', -36.8, 174.7], ['MY', 'Shah Alam', 3.1, 101.5], ['DE', 'Karlsruhe', 49, 8.4], ['CA', 'Verdun', 45.5, -73.6], ['GB', 'London', 51.5, -0.1], ['FR', 'Puteaux', 48.9, 2.2], ['AU', 'Hobart', -42.9, 147.3], ['BR', 'Curitiba', -25.4, -49.3], [null, null, null, null]];
const PAGES = ['/mushrooms/flammulina-velutipes', '/compare/flammulina-velutipes-vs-galerina-marginata', '/articles/rarest-mushrooms-in-the-world', '/news/toronto-winter-fungi', '/compare/agaricus-campestris-vs-amanita-phalloides', '/', '/mushrooms/amanita-muscaria'];
const REFS = ['google', 'google', 'direct', 'bing', 'ai', 'other', 'reddit'];
(async () => {
  const db = require('../src/db.js'); await db.dbReady;
  const c = require('@libsql/client').createClient({ url: file }), rows = [], now = Date.now();
  const add = (ago, event, meta, ip, [country, city, lat, lon], ua) => rows.push({ sql: 'INSERT INTO analytics_events (event,metadata,ip,country,city,lat,lon,user_agent,created_at) VALUES (?,?,?,?,?,?,?,?,?)', args: [event, JSON.stringify(meta), ip, country, city, lat, lon, ua, new Date(now - ago).toISOString()] });
  const H = 36e5, D = 24 * H;
  for (let d = 0; d < 70; d++) for (let k = 0; k < 1 + ((d * 7) % 6); k++) {
    const n = d * 11 + k, at = d * D + (k + 1) * 0.4 * H, ip = `10.${n % 90}.${k}.7`, city = CITIES[(n * 5 + k) % 12], ua = [PHONE, IPHONE, WIN][n % 3];
    add(at, 'guide_view', { page: PAGES[n % 7], ref: REFS[n % 7] }, ip, city, ua); add(at - 6e4, 'guide_view', { page: PAGES[(n + 3) % 7] }, ip, city, ua);
    if (n % 5 === 0) { add(at - 9e4, 'guide_click', { target: 'scan' }, ip, city, ua); add(at - 12e4, 'button_click', { button: 'analyze' }, ip, city, ua); add(at - 15e4, 'scan', { species: ['Boletus edulis', 'Gymnopus dryophilus'][n % 2], confidence: 0.87 }, ip, city, ua); }
  }
  for (let i = 0; i < 600; i++) add((i % 90) * 0.3 * D, 'guide_view', { page: PAGES[i % 7] }, `57.141.${i % 9}.${i % 200}`, [['US', 'Gallatin', 36.4, -86.4], ['US', 'New Albany', 40.1, -82.8], ['US', 'DeKalb', 41.9, -88.7]][i % 3], META);
  for (let i = 0; i < 40; i++) add(Math.floor(i / 10) * 5 * D + (i % 10) * 3e4, 'guide_view', { page: '/' }, `43.99.${i}.1`, ['SG', 'Singapore', 1.3, 103.8], MAC);
  for (let i = 0; i < 3; i++) add(i * D, 'guide_view', { page: '/' }, '10.200.0.1', CITIES[11], null);
  await c.batch(rows);
  const out = {}; for (const d of [1, 7, 30, 365]) out[d] = await db.getAudience(d);
  out.partial = await db.getAudience(30, new Date(), 60);
  await c.execute('DELETE FROM analytics_events'); out.empty = await db.getAudience(7);
  process.stdout.write(JSON.stringify(out), () => { fs.rmSync(dir, { recursive: true, force: true }); process.exit(0); });
})();
