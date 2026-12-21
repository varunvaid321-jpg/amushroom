// A story save must succeed only on the caller's own scan; missing and foreign ids get the same "not saved" result.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const os = require('os'); const fs = require('fs');
const dbFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'orgt-story-')), 't.db');
process.env.TURSO_DATABASE_URL = 'file:' + dbFile;
delete process.env.TURSO_AUTH_TOKEN;
const db = require('../src/db.js');
const { createClient } = require('@libsql/client');
test('story save reports success only for the owner', async () => {
  await db.dbReady;
  const id = (u) => u.id ?? u;
  const a = id(await db.createUser({ email: 'owner-a@example.test', name: 'A', passwordHash: 'x', passwordSalt: 'y', emailVerified: true }));
  const b = id(await db.createUser({ email: 'owner-b@example.test', name: 'B', passwordHash: 'x', passwordSalt: 'y', emailVerified: true }));
  const c = createClient({ url: 'file:' + dbFile });
  const now = new Date().toISOString();
  for (const [sid, uid] of [['syn-a', a], ['syn-b', b]]) await c.execute({ sql: 'INSERT INTO upload_batches (id, user_id, created_at, image_count) VALUES (?, ?, ?, 1)', args: [sid, uid, now] });
  assert.equal(await db.updateUploadStory({ uploadId: 'syn-a', userId: a, story: 'mine' }), true);
  assert.equal(await db.updateUploadStory({ uploadId: 'syn-a', userId: a, story: 'mine' }), true, 'same text again still counts as saved');
  assert.equal(await db.updateUploadStory({ uploadId: 'syn-b', userId: a, story: 'not mine' }), false);
  assert.equal(await db.updateUploadStory({ uploadId: 'syn-a', userId: b, story: 'not mine' }), false);
  assert.equal(await db.updateUploadStory({ uploadId: 'does-not-exist', userId: a, story: 'x' }), false);
  const rows = (await c.execute('SELECT id, user_story FROM upload_batches ORDER BY id')).rows.map(r => [r.id, r.user_story]);
  assert.deepEqual(rows, [['syn-a', 'mine'], ['syn-b', null]]);
});
