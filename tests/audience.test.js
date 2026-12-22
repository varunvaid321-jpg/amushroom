// People first: real visitors are counted once, known and disguised bots never count as people.
const assert = require('node:assert');
const { test, after } = require('node:test');
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orgt-test-')); const dbFile = path.join(tmpDir, 't.db');
process.env.TURSO_DATABASE_URL = 'file:' + dbFile; delete process.env.TURSO_AUTH_TOKEN;
after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
const { describePage, sourceName } = require('../src/audience.js');
const NOW = new Date('2026-12-22T17:00:00Z');
const PHONE = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36';
const WIN = MAC.replace('Macintosh; Intel Mac OS X 10_15_7', 'Windows NT 10.0; Win64; x64');
const META = WIN + ' (compatible; meta-webindexer/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler))';
let db, c;
const add = (o) => c.execute({ sql: 'INSERT INTO analytics_events (event,user_id,metadata,ip,country,city,lat,lon,user_agent,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
  args: [o.event || 'guide_view', o.user ?? null, JSON.stringify(o.meta || { page: '/mushrooms/amanita-muscaria' }), o.ip || '9.9.9.9', o.country ?? 'IT', o.city ?? 'Varese', 45.8, 8.8, o.ua === undefined ? PHONE : o.ua, o.at || '2026-12-22T15:00:00.000Z'] });
const fresh = async () => { db = db || require('../src/db.js'); await db.dbReady; c = c || require('@libsql/client').createClient({ url: 'file:' + dbFile }); await c.execute('DELETE FROM analytics_events'); };

test('one person with a scan: counted once, with place, pages, source and result', async () => {
  await fresh();
  await add({ meta: { page: '/', ref: 'www.google.it' }, event: 'page_view' });
  await add({ meta: { page: '/compare/a-vs-b' }, at: '2026-12-22T15:02:00.000Z' });
  await add({ event: 'scan', meta: { species: 'Boletus edulis', confidence: 0.91, uploadId: '00000000-0000-4000-8000-000000000001' }, at: '2026-12-22T15:05:00.000Z' });
  const a = await db.getAudience(7, NOW);
  assert.equal(a.people.now, 1); assert.equal(a.people.today, 1); assert.equal(a.days.length, 7); assert.equal(a.days.at(-1).people, 1); assert.equal(a.days.at(-1).scanners, 1);
  assert.deepEqual(a.places, [{ country: 'IT', city: 'Varese', lat: 45.8, lon: 8.8, people: 1 }]);
  assert.deepEqual([a.scan.scans, a.scan.people, a.scan.anonymous, a.scan.signedIn], [1, 1, 1, 0]);
  assert.equal(a.scan.list[0].species, 'Boletus edulis'); assert.equal(a.scan.list[0].confidence, 91);
  assert.deepEqual(a.sources, [{ name: 'Google search', people: 1, uses: 1 }]);
  assert.equal(a.visits.length, 1); assert.deepEqual(a.visits[0].steps.map(s => s.title), ['Home page', 'A vs b', 'Scanned Boletus edulis']);
  assert.equal(a.bots.events, 0); assert.ok(!JSON.stringify(a).includes('9.9.9.9'), 'no visitor address leaves the server');
});
test('known bots, empty browsers and a disguised crowd are bots, not people', async () => {
  await fresh();
  for (let i = 0; i < 4; i++) await add({ ua: META, ip: '1.1.1.' + i, city: 'Gallatin', country: 'US' });
  await add({ ua: null, ip: '2.2.2.2' }); await add({ ua: 'Mediapartners-Google', ip: '2.2.2.3', country: 'US', city: 'Mountain View' });
  for (let i = 0; i < 6; i++) await add({ ua: MAC, ip: `43.${i}.0.1`, city: 'Singapore', country: 'SG' });
  await add({ ua: MAC, ip: '8.8.4.4', city: 'Oslo', country: 'NO' });
  const a = await db.getAudience(30, NOW);
  assert.equal(a.people.now, 1); assert.deepEqual(a.places.map(p => p.city), ['Oslo']);
  assert.equal(a.bots.events, 12); assert.equal(a.bots.kinds.find(k => k.kind === 'Disguised bots').events, 6);
  assert.equal(a.days.reduce((s, d) => s + d.bots, 0), 12);
});
test('a crowd member who scans is a person, and many Android phones in one city are people', async () => {
  await fresh();
  for (let i = 0; i < 6; i++) await add({ ua: MAC, ip: `43.${i}.0.1`, city: 'Singapore', country: 'SG' });
  await add({ ua: MAC, ip: '43.0.0.1', city: 'Singapore', country: 'SG', event: 'scan', meta: {} });
  for (let i = 0; i < 8; i++) await add({ ip: `70.${i}.0.1`, city: 'London', country: 'GB' });
  const a = await db.getAudience(1, NOW);
  assert.equal(a.places.find(p => p.city === 'London').people, 8); assert.equal(a.scan.people, 1); assert.equal(a.places.find(p => p.city === 'Singapore').people, 1);
});
test('machine speed is a bot; a keen reader is a person', async () => {
  await fresh();
  for (let i = 0; i < 20; i++) await add({ ip: '5.5.5.5', at: new Date(+NOW - 36e5 + i * 3000).toISOString(), meta: { page: '/mushrooms/m-' + i } });
  for (let i = 0; i < 40; i++) await add({ ip: '6.6.6.6', at: new Date(+NOW - 72e5 + i * 40000).toISOString(), meta: { page: '/mushrooms/m-' + i } });
  const a = await db.getAudience(1, NOW); assert.equal(a.people.now, 1); assert.equal(a.bots.events, 20); assert.equal(a.visits[0].more, 28);
});
test('previous period, returning people, Toronto days and old signed-in member', async () => {
  await fresh();
  await add({ at: '2026-12-10T15:00:00.000Z' }); await add({ at: '2026-12-22T04:30:00.000Z' }); // 11:30pm Dec 21 in Toronto
  await add({ ip: '7.7.7.7', at: '2026-12-11T15:00:00.000Z' });
  const a = await db.getAudience(7, NOW); assert.equal(a.people.now, 1); assert.equal(a.people.before, 2); assert.equal(a.people.returning, 1);
  assert.equal(a.days.at(-2).people, 1); assert.equal(a.people.today, 0); assert.equal(a.comparable, false);
  const y = await db.getAudience(365, NOW); assert.equal(y.step, 'month'); assert.equal(y.days.length, 13); assert.equal(y.days.at(-1).people, 2); assert.equal(y.people.now, 2); assert.equal((await db.getAudience('junk', NOW)).span, 30);
});
test('empty database, broken details and names', async () => {
  await fresh(); let a = await db.getAudience(7, NOW); assert.equal(a.people.now, 0); assert.equal(a.firstRecorded, null);
  await c.execute({ sql: "INSERT INTO analytics_events (event,metadata,ip,user_agent,created_at) VALUES ('guide_view','{bad','not-an-ip',?,?)", args: [MAC, '2026-12-22 15:00:00'] });
  a = await db.getAudience(7, NOW); assert.equal(a.people.now, 1);
  assert.deepEqual(describePage('guide_view', { page: '/news/toronto-winter-fungi/' }), { kind: 'News', title: 'Toronto winter fungi' });
  for (const bad of ['%zz', '%E0%A4', '%']) assert.equal(describePage('guide_view', { page: '/mushrooms/' + bad }).kind, 'Mushroom page');
  assert.equal(sourceName('www.google.co.uk'), 'Google search'); assert.equal(sourceName('gemini.google.com'), 'AI assistants'); assert.equal(sourceName('notgoogle.com'), 'notgoogle.com');
  assert.equal(sourceName('direct'), 'Typed the address or a private link'); assert.equal(sourceName('<b>x'), 'Another site'); assert.equal(sourceName(''), null);
});
