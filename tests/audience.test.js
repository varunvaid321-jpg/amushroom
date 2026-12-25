// People first: real visitors are counted once, named and possible bots never count as people.
const assert = require('node:assert');
const { test, after } = require('node:test');
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orgt-test-')); const dbFile = path.join(tmpDir, 't.db');
process.env.TURSO_DATABASE_URL = 'file:' + dbFile; delete process.env.TURSO_AUTH_TOKEN;
after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
const { describePage, sourceName, cleanSource } = require('../src/audience.js');
const NOW = new Date('2026-12-22T17:00:00Z');
const NEXT = new Date('2026-12-23T17:00:00Z'); // week and month reports end yesterday, so visits of the 22nd are read on the 23rd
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
  await add({ meta: { page: '/', ref: 'google' }, event: 'page_view' });
  await add({ meta: { page: '/compare/a-vs-b' }, at: '2026-12-22T15:02:00.000Z' });
  await add({ event: 'scan', meta: { species: 'Boletus edulis', confidence: 0.91, uploadId: '00000000-0000-4000-8000-000000000001' }, at: '2026-12-22T15:05:00.000Z' });
  const a = await db.getAudience(7, NEXT);
  assert.equal(a.people.now, 1); assert.equal(a.people.today, 0); assert.equal(a.days.length, 7); assert.equal(a.days.at(-1).people, 1); assert.equal(a.days.at(-1).scanners, 1);
  assert.deepEqual(a.places, [{ country: 'IT', city: 'Varese', lat: 45.8, lon: 8.8, people: 1 }]);
  assert.deepEqual([a.scan.scans, a.scan.people, a.scan.anonymous, a.scan.signedIn], [1, 1, 1, 0]);
  assert.equal(a.scan.list[0].species, 'Boletus edulis'); assert.equal(a.scan.list[0].confidence, 91);
  assert.deepEqual(a.sources, [{ name: 'Google search', people: 1, uses: 1 }]);
  assert.equal(a.visits.length, 1); assert.deepEqual(a.visits[0].steps.map(s => s.title), ['Home page', 'A vs b', 'Scanned Boletus edulis']);
  assert.equal(a.bots.events, 0); assert.ok(!JSON.stringify(a).includes('9.9.9.9'), 'no visitor address leaves the server');
});
const at = (min) => new Date(+NOW - 36e5 + min * 6e4).toISOString();
test('named bots are bots; a missing or unnamed browser is unknown, neither bot nor person', async () => {
  await fresh();
  for (let i = 0; i < 4; i++) await add({ ua: META, ip: '1.1.1.' + i, city: 'Gallatin', country: 'US' });
  await add({ ua: 'Mediapartners-Google', ip: '2.2.2.3' }); await add({ ua: null, ip: '2.2.2.2' }); await add({ ua: 'SomeApp/1.0', ip: '2.2.2.4' }); await add({ ua: MAC, ip: '8.8.4.4', city: 'Oslo', country: 'NO' });
  const a = await db.getAudience(30, NEXT);
  assert.equal(a.people.now, 1); assert.deepEqual(a.places.map(p => p.city), ['Oslo']); assert.equal(a.bots.events, 5); assert.equal(a.unknown, 2); assert.equal(a.days.reduce((s, d) => s + d.bots, 0), 5);
});
test('five identical browsers in one city are people, together or through the day', async () => {
  await fresh();
  for (let i = 0; i < 5; i++) await add({ ua: WIN, ip: `70.${i}.0.1`, city: 'London', country: 'GB', at: at(i) }); // same minutes, different networks
  for (let i = 0; i < 5; i++) await add({ ua: WIN, ip: `80.1.${i}.1`, city: 'Leeds', country: 'GB', at: at(-i * 60) }); // one network, hours apart
  const a = await db.getAudience(7, NEXT); assert.equal(a.people.now, 10); assert.equal(a.bots.events, 0);
});
test('a burst marks only its own visits: a later visit from the same address is a person', async () => {
  await fresh();
  for (let i = 0; i < 6; i++) await add({ ua: MAC, ip: `43.9.${i}.1`, city: 'Singapore', country: 'SG', at: '2026-12-20T15:0' + i + ':00.000Z' });
  await add({ ua: MAC, ip: '43.9.0.1', city: 'Singapore', country: 'SG', at: at(0) });
  let a = await db.getAudience(7, NEXT); assert.equal(a.bots.events, 6); assert.equal(a.bots.kinds[0].kind, 'Possible bots'); assert.equal(a.people.now, 1); assert.equal((await db.getAudience(7, NOW)).people.today, 1);
  await add({ ua: MAC, ip: '43.9.3.1', event: 'scan', meta: { species: 'Boletus edulis', uploadId: 'secret-upload-id' }, at: '2026-12-20T15:20:00.000Z' });
  a = await db.getAudience(7, NEXT); assert.equal(a.scan.people, 1); assert.equal(a.bots.events, 5); assert.ok(!JSON.stringify(a).includes('secret-upload'));
});
test('machine speed marks only the fast pages; a keen reader is a person', async () => {
  await fresh();
  for (let i = 0; i < 20; i++) await add({ ip: '5.5.5.5', at: new Date(+NOW - 36e5 + i * 3000).toISOString(), meta: { page: '/mushrooms/m-' + i } });
  await add({ ip: '5.5.5.5', at: at(40) });
  for (let i = 0; i < 40; i++) await add({ ip: '6.6.6.6', at: new Date(+NOW - 72e5 + i * 40000).toISOString(), meta: { page: '/mushrooms/m-' + i } });
  const a = await db.getAudience(1, NOW); assert.equal(a.people.now, 2); assert.equal(a.bots.events, 20); assert.equal(a.people.pageViews, 41);
});
test('shared device: each account keeps its own scans and earlier anonymous visits stay anonymous', async () => {
  await fresh();
  await c.execute("INSERT OR IGNORE INTO users (id,name,email,password_hash,created_at) VALUES (901,'Secret Name','one@example.org','x','2026-01-01'),(902,'Other Name','two@example.org','x','2026-01-01')");
  await add({ at: at(0) }); await add({ user: 901, event: 'scan', meta: { species: 'A' }, at: at(1) }); await add({ user: 902, event: 'scan', meta: { species: 'B' }, at: at(2) }); await add({ event: 'scan', meta: { species: 'C' }, at: at(3) });
  const a = await db.getAudience(1, NOW); assert.equal(a.people.now, 3); assert.equal(a.people.signedIn, 2); assert.deepEqual([a.scan.signedIn, a.scan.anonymous, a.scan.scans], [2, 1, 3]);
  assert.deepEqual(a.scan.list.map(s => [s.species, s.who]), [['C', null], ['B', 'Signed-in member'], ['A', 'Signed-in member']]);
  assert.ok(!/Secret|Other Name|example\.org|90[12]/.test(JSON.stringify(a)), 'no name, email or account number leaves the server');
});
test('too much to read: says it is incomplete instead of showing it as the full total', async () => {
  await fresh();
  for (let i = 0; i < 12; i++) await add({ ip: `90.${i}.0.1`, at: `2026-12-${22 - i}T15:00:00.000Z` });
  const all = await db.getAudience(7, NEXT), cut = await db.getAudience(7, NEXT, 4), prior = await db.getAudience(7, NEXT, 9);
  assert.equal(all.complete, true); assert.equal(all.readFrom, null); assert.equal(all.people.now, 7);
  assert.equal(cut.complete, false); assert.equal(cut.readFrom, '2026-12-19'); assert.equal(cut.comparable, false);
  assert.equal(prior.complete, true); assert.equal(prior.people.now, 7); assert.equal(prior.comparable, false);
});
test('more than one page of rows with equal times: every row read once', async () => {
  await fresh();
  await c.execute({ sql: "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<12000) INSERT INTO analytics_events (event,metadata,ip,user_agent,created_at) SELECT 'guide_view','{}','1.1.1.1',?,'2026-12-22T15:00:0' || (i % 3) || '.000Z' FROM n", args: [META] });
  const t = Date.now(), a = await db.getAudience(7, NEXT); assert.equal(a.bots.events, 12000); assert.ok(Date.now() - t < 4000);
});
test('Toronto day edges, both sides', async () => {
  await fresh();
  await add({ ip: '3.3.3.1', at: '2026-12-16T05:00:00.000Z' }); await add({ ip: '3.3.3.2', at: '2026-12-16T04:59:59.000Z' }); // first minute of Dec 16, last second of Dec 15
  const a = await db.getAudience(7, NEXT); assert.equal(a.days[0].day, '2026-12-16'); assert.equal(a.people.now, 1); assert.equal(a.people.before, 1);
});
test('previous period, returning people, Toronto days and old signed-in member', async () => {
  await fresh();
  await add({ at: '2026-12-10T15:00:00.000Z' }); await add({ at: '2026-12-22T04:30:00.000Z' }); // 11:30pm Dec 21 in Toronto
  await add({ ip: '7.7.7.7', at: '2026-12-11T15:00:00.000Z' });
  const a = await db.getAudience(7, NEXT); assert.equal(a.people.now, 1); assert.equal(a.people.before, 2); assert.equal(a.people.returning, 1);
  assert.equal(a.days.at(-2).people, 1); assert.equal(a.people.today, 0); assert.equal(a.comparable, false);
  const y = await db.getAudience(365, NOW); assert.equal(y.step, 'month'); assert.equal(y.days.length, 13); assert.equal(y.days.at(-1).people, 2); assert.equal(y.people.now, 2); assert.equal((await db.getAudience('junk', NOW)).span, 30);
});
test('empty database, broken details and names', async () => {
  await fresh(); let a = await db.getAudience(7, NEXT); assert.equal(a.people.now, 0); assert.equal(a.firstRecorded, null);
  await c.execute({ sql: "INSERT INTO analytics_events (event,metadata,ip,user_agent,created_at) VALUES ('guide_view','{bad','not-an-ip',?,?)", args: [MAC, '2026-12-22 15:00:00'] });
  a = await db.getAudience(7, NEXT); assert.equal(a.people.now, 1);
  assert.deepEqual(describePage('guide_view', { page: '/news/toronto-winter-fungi/' }), { kind: 'News', title: 'Toronto winter fungi' });
  for (const bad of ['%zz', '%E0%A4', '%']) assert.equal(describePage('guide_view', { page: '/mushrooms/' + bad }).kind, 'Mushroom page');
  assert.equal(sourceName('ai'), 'AI assistants'); assert.equal(sourceName('direct'), 'Typed the address or a private link'); assert.equal(sourceName(''), null);
  for (const bad of ['user-123.example.com', 'constructor', '__proto__', 'mailing-id-77', 5, {}, ['google']]) { assert.equal(cleanSource(bad), 'other'); assert.equal(sourceName(bad), 'Another site'); }
});
// Days that are still counting never enter the trend, its totals or its comparison.
const span = (a) => [a.days[0].day, a.days.at(-1).day, a.days.length];
test('the trend ends yesterday, right up to and just after midnight in Toronto', async () => {
  await fresh();
  await add({ ip: '4.4.4.1', at: '2026-12-22T15:00:00.000Z' }); await add({ ip: '4.4.4.2', at: '2026-12-23T04:57:00.000Z' }); await add({ ip: '4.4.4.3', at: '2026-12-23T05:00:00.000Z' }); // Dec 22 10:00, Dec 22 23:57, Dec 23 00:00
  for (const [clock, last, day22, today] of [['2026-12-23T04:58:00Z', '2026-12-21', undefined, 2], ['2026-12-23T04:59:59Z', '2026-12-21', undefined, 2], ['2026-12-23T05:00:00Z', '2026-12-22', 2, 1], ['2026-12-23T06:00:00Z', '2026-12-22', 2, 1]]) for (const n of [7, 30]) {
    const a = await db.getAudience(n, new Date(clock)); assert.equal(a.days.length, n, clock); assert.equal(a.days.at(-1).day, last, clock);
    assert.equal(a.days.find(d => d.day === '2026-12-22')?.people, day22, clock); assert.equal(a.people.today, clock < '2026-12-23T05' ? 2 : today, clock); assert.equal(a.people.now, day22 ?? 0, clock);
  }
});
test('the trend keeps whole calendar days over both clock changes and month and year ends', async () => {
  await fresh();
  for (const [clock, first, last] of [['2026-03-09T04:30:00Z', '2026-03-02', '2026-03-08'], ['2026-03-09T03:59:00Z', '2026-03-01', '2026-03-07'], ['2026-11-02T04:59:00Z', '2026-10-25', '2026-10-31'], ['2026-11-02T05:00:00Z', '2026-10-26', '2026-11-01'], ['2027-01-01T05:00:00Z', '2026-12-25', '2026-12-31'], ['2028-03-01T05:00:00Z', '2028-02-23', '2028-02-29']]) assert.deepEqual(span(await db.getAudience(7, new Date(clock))), [first, last, 7], clock);
  // The long and the short day: first and last minute are in, the minutes around them are not
  for (const [from, to, day, clock] of [['2026-03-08T05:00:00.000Z', '2026-03-09T03:59:59.000Z', '2026-03-08', '2026-03-09T12:00:00Z'], ['2026-11-01T04:00:00.000Z', '2026-11-02T04:59:59.000Z', '2026-11-01', '2026-11-02T12:00:00Z']]) {
    await c.execute('DELETE FROM analytics_events'); const near = (t, ms) => new Date(Date.parse(t) + ms).toISOString();
    await add({ ip: '5.1.1.1', at: from }); await add({ ip: '5.2.2.2', at: to }); await add({ ip: '5.3.3.3', at: near(from, -1000) }); await add({ ip: '5.4.4.4', at: near(to, 1000) });
    const a = await db.getAudience(7, new Date(clock)); assert.equal(a.days.at(-1).day, day); assert.equal(a.days.at(-1).people, 2, day); assert.equal(a.days.at(-2).people, 1, day); assert.equal(a.people.now, 3); assert.equal(a.people.today, 1);
  }
});
test('today changes no total, comparison or list of a week or month; empty finished days stay as zero', async () => {
  await fresh();
  await add({ ip: '6.1.1.1', at: '2026-11-01T15:00:00.000Z' }); await add({ ip: '6.1.1.2', at: '2026-12-12T15:00:00.000Z' }); await add({ ip: '6.1.1.3', at: '2026-12-18T15:00:00.000Z' }); await add({ ip: '6.1.1.4', at: '2026-12-22T15:00:00.000Z' });
  const strip = (a) => ({ ...a, people: { ...a.people, today: 0 } }), was = await db.getAudience(7, NEXT);
  assert.deepEqual(was.days.map(d => d.people), [0, 0, 1, 0, 0, 0, 1]); assert.equal(was.people.now, 2); assert.equal(was.people.before, 1); assert.equal(was.comparable, true);
  await add({ ip: '6.1.1.4', at: '2026-12-23T15:00:00.000Z' }); await add({ ip: '6.9.9.9', event: 'scan', meta: { species: 'Boletus edulis' }, at: '2026-12-23T15:01:00.000Z' }); await add({ ua: META, ip: '1.1.1.1', at: '2026-12-23T15:02:00.000Z' });
  const now = await db.getAudience(7, NEXT); assert.equal(now.people.today, 2); assert.deepEqual(strip(now), strip(was));
  const one = await db.getAudience(1, NEXT); assert.equal(one.people.now, 2); assert.equal(one.scan.scans, 1); assert.equal(one.bots.events, 1); assert.deepEqual(span(one), ['2026-12-23', '2026-12-23', 1]);
  // A visit that arrives late still lands on its own finished day
  await add({ ip: '6.7.7.7', at: '2026-12-20T15:00:00.000Z' }); assert.equal((await db.getAudience(7, NEXT)).days.find(d => d.day === '2026-12-20').people, 1);
});

test('a visit today never relabels a finished day: place, device, visits and scans stay as they were', async () => {
  await fresh();
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  await c.execute("INSERT OR IGNORE INTO users (id,name,email,password_hash,created_at) VALUES (901,'Secret Name','one@example.org','x','2026-01-01')");
  await add({ user: 901, ua: MAC, city: 'Toronto', country: 'CA', at: '2026-12-22T15:00:00.000Z' });
  await add({ user: 901, ua: MAC, city: 'Toronto', country: 'CA', event: 'scan', meta: { species: 'Boletus edulis' }, at: '2026-12-22T15:01:00.000Z' });
  const strip = (a) => ({ ...a, people: { ...a.people, today: 0 } }), was = {}; for (const n of [7, 30]) was[n] = strip(await db.getAudience(n, NEXT));
  await add({ user: 901, ua: IPHONE, city: 'Buffalo', country: 'US', at: '2026-12-23T15:00:00.000Z' });
  for (const n of [7, 30]) { const a = await db.getAudience(n, NEXT); assert.equal(a.people.today, 1); assert.deepEqual(strip(a), was[n]); assert.equal(a.places[0].city, 'Toronto'); assert.equal(a.devices[0].name, 'Mac'); assert.equal(a.countryDays[0].name, 'CA'); }
  const one = await db.getAudience(1, NEXT); assert.deepEqual([one.places[0].city, one.devices[0].name, one.visits.length, one.visits[0].city, one.visits[0].device], ['Buffalo', 'iPhone', 1, 'Buffalo', 'iPhone']);
  // The next day both are finished: one person, at their newest place, and each visit keeps its own place and device
  const next = await db.getAudience(7, new Date('2026-12-24T17:00:00Z')); assert.equal(next.people.now, 1); assert.deepEqual(next.places.map(p => [p.city, p.people]), [['Buffalo', 1]]);
  assert.deepEqual(next.visits.map(v => [v.city, v.device]), [['Buffalo', 'iPhone'], ['Toronto', 'Mac']]); assert.deepEqual([next.scan.list[0].city, next.scan.list[0].country], ['Toronto', 'CA']);
});
test('a place missing in this period comes from an earlier visit, never from a later one', async () => {
  await fresh();
  const none = (at) => c.execute({ sql: 'INSERT INTO analytics_events (event,metadata,ip,user_agent,created_at) VALUES (?,?,?,?,?)', args: ['guide_view', '{}', '9.9.9.9', PHONE, at] });
  await none('2026-12-22T15:00:00.000Z'); await add({ city: 'Buffalo', country: 'US', at: '2026-12-23T15:00:00.000Z' });
  let a = await db.getAudience(7, NEXT); assert.deepEqual([a.places[0].country, a.visits[0].country], [null, null]);
  await add({ city: 'Toronto', country: 'CA', at: '2026-12-10T15:00:00.000Z' });
  a = await db.getAudience(7, NEXT); assert.deepEqual([a.places[0].city, a.visits[0].city], ['Toronto', 'Toronto']);
});
test('bots over midnight: both sides are marked, once, and later visits change nothing', async () => {
  await fresh();
  const mid = Date.parse('2026-12-23T05:00:00Z'), t = (s) => new Date(mid + s * 1000).toISOString();
  for (let i = 0; i < 16; i++) await add({ ip: '5.5.5.5', at: t(-24 + i * 3), meta: { page: '/mushrooms/m-' + i } }); // speed: 8 pages before midnight, 8 after
  for (let i = 0; i < 6; i++) await add({ ua: MAC, ip: `43.9.${i}.1`, city: 'Singapore', country: 'SG', at: t(-120 + i * 45) }); // burst: 3 before, 3 after
  await add({ ip: '6.6.6.6', at: t(-60) }); await add({ ip: '6.6.6.6', at: t(60) }); // a person who stayed up late
  const wk = await db.getAudience(7, NEXT), day = await db.getAudience(1, NEXT);
  assert.equal(wk.bots.events, 11); assert.equal(day.bots.events, 11); assert.deepEqual([wk.people.now, day.people.now, wk.people.today], [1, 1, 1]); assert.equal(wk.days.at(-1).bots, 11);
  await add({ ip: '5.5.5.5', at: t(3600) }); await add({ ua: MAC, ip: '43.9.1.1', at: t(7200) });
  const later = await db.getAudience(7, NEXT); assert.equal(later.people.today, 3); assert.deepEqual({ ...later, people: { ...later.people, today: 1 } }, wk);
});
