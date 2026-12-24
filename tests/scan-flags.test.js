// The warnings of a scan are kept when it is saved. Throwaway database, no network. Run: node --test tests/scan-flags.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scan-flags-'));
process.env.TURSO_DATABASE_URL = `file:${path.join(dir, 'test.db')}`;
delete process.env.TURSO_AUTH_TOKEN;
const db = require('../src/db');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('saved scans keep notMushroom and unreadable; scans without flags read as no warning', async () => {
  await db.dbReady;
  const user = await db.createUser({ name: 'T', email: 'flags@example.com', passwordHash: 'x', passwordSalt: 'y', emailVerified: true });
  const base = { userId: user.id ?? user, sessionId: null, images: ['aGk='], imageMeta: [{ mimeType: 'image/png' }], photoRoles: ['top'], matches: [{ scientificName: 'A a', score: 90 }], consistencyCheck: null };
  const read = async (scanFlags) => { const d = await db.getUserUploadDetail(base.userId, await db.createUploadRecord({ ...base, scanFlags })); return [d.notMushroom, d.unreadable, d.conflicting, d.moreDangers]; };
  assert.deepEqual(await read({ notMushroom: true, unreadable: 2, conflicting: true, moreDangers: [{ commonName: 'D', score: 9, edible: 'Deadly poisonous' }] }), [true, 2, true, [{ commonName: 'D', score: 9, edible: 'Deadly poisonous' }]]);
  assert.deepEqual(await read({ notMushroom: false, unreadable: 0 }), [false, 0, false, []]);
  assert.deepEqual(await read(undefined), [false, 0, false, []]);
});
