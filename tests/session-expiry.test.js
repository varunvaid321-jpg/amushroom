// A session is invalid from its exact expiry instant onward (Doof #448, #453).
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const os = require('os'); const fs = require('fs');
const dbFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'orgt-sess-')), 't.db');
process.env.TURSO_DATABASE_URL = 'file:' + dbFile;
delete process.env.TURSO_AUTH_TOKEN;
const db = require('../src/db.js');
test('cleanup removes sessions at or before now and keeps future ones', async () => {
  await db.dbReady;
  const u = await db.createUser({ email: 'sess@example.test', name: 'S', passwordHash: 'x', passwordSalt: 'y', emailVerified: true });
  const uid = u.id ?? u;
  const T = Date.parse('2030-01-01T00:00:00.000Z');
  const RealDate = Date;
  global.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [T])); } static now() { return T; } };
  try {
    for (const [sid, ms] of [['minus', T - 1], ['equal', T], ['plus', T + 1]])
      await db.createSession({ sessionId: sid, userId: uid, expiresAt: new RealDate(ms).toISOString(), ip: null, userAgent: null });
    await db.deleteExpiredSessions();
  } finally { global.Date = RealDate; }
  const left = [];
  for (const sid of ['minus', 'equal', 'plus']) if (await db.getSessionWithUser(sid)) left.push(sid);
  assert.deepEqual(left, ['plus']);
});
test('request auth treats the exact expiry instant as expired', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(src, /expiresAt <= Date\.now\(\)/);
  assert.doesNotMatch(src, /expiresAt < Date\.now\(\)/);
});
