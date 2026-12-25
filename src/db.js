const crypto = require('node:crypto');
const { isIP } = require('net');
const { buildAudience } = require('./audience.js');
const { createClient } = require('@libsql/client');

const TURSO_URL = process.env.TURSO_DATABASE_URL || 'file:data/amushroom.db';
const TURSO_TOKEN = process.env.TURSO_AUTH_TOKEN;

const client = createClient({
  url: TURSO_URL,
  authToken: TURSO_TOKEN
});

const ANON_SCAN_LIMIT = Number(process.env.ANON_SCAN_LIMIT || 3);
const FREE_SCAN_LIMIT = Number(process.env.FREE_SCAN_LIMIT || 5);
const PRO_SCAN_DAILY_LIMIT = Number(process.env.PRO_SCAN_DAILY_LIMIT || 50);
// Combined daily budget for ALL not-signed-up scans (protects identification credits).
const ANON_DAILY_CAP = Number(process.env.ANON_DAILY_CAP || 50);
const HOURLY_SCAN_LIMIT = Number(process.env.HOURLY_SCAN_LIMIT || 15);
const IP_DAILY_SCAN_LIMIT = Number(process.env.IP_DAILY_SCAN_LIMIT || 60);
const ABUSE_FLAG_THRESHOLD = Number(process.env.ABUSE_FLAG_THRESHOLD || 30);

// Schema + migration — run once at startup
const dbReady = (async () => {
  const isFile = TURSO_URL.startsWith('file:');
  if (isFile) {
    await client.execute('PRAGMA journal_mode=WAL');
    await client.execute('PRAGMA foreign_keys=ON');
  }

  // Create tables
  await client.execute(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    name TEXT,
    password_hash TEXT,
    password_salt TEXT,
    google_sub TEXT UNIQUE,
    email_verified INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`);

  await client.execute(`CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    ip TEXT,
    user_agent TEXT,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  )`);

  await client.execute(`CREATE TABLE IF NOT EXISTS upload_batches (
    id TEXT PRIMARY KEY,
    user_id INTEGER,
    session_id TEXT,
    created_at TEXT NOT NULL,
    image_count INTEGER NOT NULL,
    primary_match TEXT,
    primary_confidence INTEGER,
    mixed_species INTEGER NOT NULL DEFAULT 0,
    consistency_message TEXT,
    FOREIGN KEY(user_id) REFERENCES users(id)
  )`);

  await client.execute(`CREATE TABLE IF NOT EXISTS upload_images (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id TEXT NOT NULL,
    role TEXT,
    filename TEXT,
    mime_type TEXT,
    bytes INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    image_blob BLOB NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY(batch_id) REFERENCES upload_batches(id) ON DELETE CASCADE
  )`);

  await client.execute(`CREATE TABLE IF NOT EXISTS identification_matches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id TEXT NOT NULL,
    rank INTEGER NOT NULL,
    scientific_name TEXT,
    common_name TEXT,
    confidence INTEGER,
    edibility TEXT,
    psychedelic TEXT,
    raw_json TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY(batch_id) REFERENCES upload_batches(id) ON DELETE CASCADE
  )`);

  await client.execute(`CREATE TABLE IF NOT EXISTS analytics_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event TEXT NOT NULL,
    user_id INTEGER,
    metadata TEXT,
    ip TEXT,
    country TEXT,
    city TEXT,
    user_agent TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await client.execute(`CREATE INDEX IF NOT EXISTS idx_analytics_created ON analytics_events(created_at)`);
  await client.execute(`CREATE INDEX IF NOT EXISTS idx_analytics_event ON analytics_events(event)`);

  await client.execute(`CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  )`);

  await client.execute(`CREATE TABLE IF NOT EXISTS scan_quotas (
    ip TEXT PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 0,
    first_scan_at TEXT NOT NULL
  )`);

  // Per-day identification usage by tier. "scans" for anonymous is also the
  // reservation counter for ANON_DAILY_CAP; "calls" counts paid Kindwise requests.
  await client.execute(`CREATE TABLE IF NOT EXISTS kindwise_usage (
    day TEXT NOT NULL,
    tier TEXT NOT NULL,
    scans INTEGER NOT NULL DEFAULT 0,
    calls INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, tier)
  )`);

  await client.execute(`CREATE TABLE IF NOT EXISTS feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    email TEXT,
    name TEXT,
    message TEXT NOT NULL,
    also_email INTEGER NOT NULL DEFAULT 0,
    ip TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(user_id) REFERENCES users(id)
  )`);

  await client.execute(`CREATE TABLE IF NOT EXISTS internal_ips (
    ip TEXT PRIMARY KEY,
    first_seen TEXT NOT NULL
  )`);
  await client.execute(`CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    stripe_subscription_id TEXT,
    amount_cents INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'usd',
    status TEXT NOT NULL,
    stripe_session_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(user_id) REFERENCES users(id)
  )`);

  // Migration: add stripe_session_id column if missing
  try {
    await client.execute("ALTER TABLE payments ADD COLUMN stripe_session_id TEXT");
  } catch { /* column already exists */ }

  await client.execute(`CREATE TABLE IF NOT EXISTS abuse_flags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    ip TEXT,
    reason TEXT NOT NULL,
    metadata TEXT,
    resolved INTEGER NOT NULL DEFAULT 0,
    resolved_by INTEGER,
    notified INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(user_id) REFERENCES users(id)
  )`);

  await client.execute(`CREATE TABLE IF NOT EXISTS scan_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    ip TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(user_id) REFERENCES users(id)
  )`);
  await client.execute(`CREATE INDEX IF NOT EXISTS idx_scan_log_user_created ON scan_log(user_id, created_at)`);
  await client.execute(`CREATE INDEX IF NOT EXISTS idx_scan_log_ip_created ON scan_log(ip, created_at)`);

  // Immutable audit log — NEVER DELETE records. 3-year retention minimum.
  // Tracks: signups, tier changes, payments, subscription cancellations
  await client.execute(`CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_type TEXT NOT NULL,
    user_id INTEGER,
    user_email TEXT,
    details TEXT,
    ip TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await client.execute(`CREATE INDEX IF NOT EXISTS idx_audit_log_user_id ON audit_log(user_id)`);
  await client.execute(`CREATE INDEX IF NOT EXISTS idx_audit_log_event_type ON audit_log(event_type)`);

  await client.execute(`CREATE TABLE IF NOT EXISTS newsletter_subscribers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    name TEXT,
    country TEXT,
    subscribed_at TEXT NOT NULL DEFAULT (datetime('now')),
    unsubscribed_at TEXT
  )`);

  await client.execute(`CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id)`);
  await client.execute(`CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at)`);
  await client.execute(`CREATE INDEX IF NOT EXISTS idx_reset_tokens_token ON password_reset_tokens(token)`);
  await client.execute(`CREATE INDEX IF NOT EXISTS idx_upload_batches_user_id ON upload_batches(user_id)`);
  await client.execute(`CREATE INDEX IF NOT EXISTS idx_upload_images_batch_id ON upload_images(batch_id)`);
  await client.execute(`CREATE INDEX IF NOT EXISTS idx_identification_matches_batch_id ON identification_matches(batch_id)`);

  // Safe migrations
  const migrations = [
    "ALTER TABLE users ADD COLUMN tier TEXT NOT NULL DEFAULT 'free'",
    "ALTER TABLE users ADD COLUMN scans_today INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE users ADD COLUMN scans_today_date TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE analytics_events ADD COLUMN user_agent TEXT",
    "ALTER TABLE upload_batches ADD COLUMN user_story TEXT",
    "ALTER TABLE users ADD COLUMN stripe_customer_id TEXT",
    "ALTER TABLE users ADD COLUMN stripe_subscription_id TEXT",
    "ALTER TABLE users ADD COLUMN suspended INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE users ADD COLUMN membership_started_at TEXT",
    "ALTER TABLE users ADD COLUMN is_internal INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE users ADD COLUMN membership_expires_at TEXT",
    "ALTER TABLE analytics_events ADD COLUMN lat REAL",
    "ALTER TABLE analytics_events ADD COLUMN lon REAL"
  ];
  for (const sql of migrations) {
    try { await client.execute(sql); } catch { /* column already exists */ }
  }
})();

function nowIso() {
  return new Date().toISOString();
}

function rowToUser(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    email: row.email,
    name: row.name || '',
    emailVerified: Boolean(row.email_verified),
    tier: row.tier || 'free',
    scans_today: Number(row.scans_today || 0),
    scans_today_date: row.scans_today_date || '',
    stripe_customer_id: row.stripe_customer_id || null,
    stripe_subscription_id: row.stripe_subscription_id || null,
    suspended: Number(row.suspended || 0),
    membership_started_at: row.membership_started_at || null,
    membership_expires_at: row.membership_expires_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function getPublicUser(id) {
  const result = await client.execute({
    sql: 'SELECT id, email, name, email_verified, tier, scans_today, scans_today_date, stripe_customer_id, stripe_subscription_id, membership_started_at, membership_expires_at, created_at, updated_at FROM users WHERE id = ?',
    args: [Number(id)]
  });
  const row = result.rows[0];
  if (!row) return null;
  return {
    id: Number(row.id),
    email: row.email,
    name: row.name || '',
    emailVerified: Boolean(row.email_verified),
    tier: row.tier || 'free',
    stripe_customer_id: row.stripe_customer_id || null,
    stripe_subscription_id: row.stripe_subscription_id || null,
    hasStripeCustomer: !!(row.stripe_customer_id),
    membershipStartedAt: row.membership_started_at || null,
    membershipExpiresAt: row.membership_expires_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function createUser({ email, name, passwordHash, passwordSalt, googleSub, emailVerified }) {
  const now = nowIso();
  const result = await client.execute({
    sql: `INSERT INTO users (email, name, password_hash, password_salt, google_sub, email_verified, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [email, name || null, passwordHash || null, passwordSalt || null, googleSub || null, emailVerified ? 1 : 0, now, now]
  });
  return getPublicUser(Number(result.lastInsertRowid));
}

async function findUserAuthByEmail(email) {
  const result = await client.execute({
    sql: 'SELECT * FROM users WHERE email = ?',
    args: [email]
  });
  return result.rows[0] ? { ...result.rows[0], id: Number(result.rows[0].id) } : null;
}

async function findUserAuthByGoogleSub(sub) {
  const result = await client.execute({
    sql: 'SELECT * FROM users WHERE google_sub = ?',
    args: [sub]
  });
  return result.rows[0] ? { ...result.rows[0], id: Number(result.rows[0].id) } : null;
}

async function attachGoogleIdentity({ userId, googleSub, emailVerified }) {
  await client.execute({
    sql: 'UPDATE users SET google_sub = ?, email_verified = ?, updated_at = ? WHERE id = ?',
    args: [googleSub, emailVerified ? 1 : 0, nowIso(), Number(userId)]
  });
  return getPublicUser(userId);
}

async function updateUserName({ userId, name }) {
  await client.execute({
    sql: 'UPDATE users SET name = ?, updated_at = ? WHERE id = ?',
    args: [name || '', nowIso(), Number(userId)]
  });
}

async function createSession({ sessionId, userId, expiresAt, ip, userAgent }) {
  const now = nowIso();
  await client.execute({
    sql: `INSERT INTO sessions (id, user_id, created_at, expires_at, last_seen_at, ip, user_agent)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [sessionId, Number(userId), now, expiresAt, now, ip || null, userAgent || null]
  });
}

async function getSessionWithUser(sessionId) {
  const result = await client.execute({
    sql: `SELECT
      s.id AS session_id,
      s.user_id,
      s.expires_at,
      s.last_seen_at,
      u.id,
      u.email,
      u.name,
      u.email_verified,
      u.tier,
      u.scans_today,
      u.scans_today_date,
      u.stripe_customer_id,
      u.stripe_subscription_id,
      u.membership_started_at,
      u.membership_expires_at,
      u.created_at,
      u.updated_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.id = ?`,
    args: [sessionId]
  });
  if (!result.rows[0]) return null;
  const row = result.rows[0];
  return { ...row, user_id: Number(row.user_id), id: Number(row.id) };
}

async function touchSession(sessionId) {
  await client.execute({
    sql: 'UPDATE sessions SET last_seen_at = ? WHERE id = ?',
    args: [nowIso(), sessionId]
  });
}

async function deleteSession(sessionId) {
  await client.execute({
    sql: 'DELETE FROM sessions WHERE id = ?',
    args: [sessionId]
  });
}

async function deleteExpiredSessions() {
  await client.execute({
    sql: 'DELETE FROM sessions WHERE expires_at < ?',
    args: [nowIso()]
  });
}

async function createUploadRecord({ userId, sessionId, images, imageMeta, photoRoles, matches, consistencyCheck }) {
  const batchId = crypto.randomUUID();
  const now = nowIso();
  const top = matches[0] || null;

  const tx = await client.transaction('write');
  try {
    await tx.execute({
      sql: `INSERT INTO upload_batches (id, user_id, session_id, created_at, image_count, primary_match, primary_confidence, mixed_species, consistency_message)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        batchId,
        userId ? Number(userId) : null,
        sessionId || null,
        now,
        images.length,
        top?.scientificName || null,
        Number.isFinite(Number(top?.score)) ? Number(top.score) : null,
        consistencyCheck?.likelyMixed ? 1 : 0,
        consistencyCheck?.message || null
      ]
    });

    for (let i = 0; i < images.length; i++) {
      const b64 = images[i];
      const buffer = Buffer.from(String(b64 || ''), 'base64');
      const meta = Array.isArray(imageMeta) ? imageMeta[i] || {} : {};
      const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

      await tx.execute({
        sql: `INSERT INTO upload_images (batch_id, role, filename, mime_type, bytes, sha256, image_blob, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          batchId,
          Array.isArray(photoRoles) ? photoRoles[i] || null : null,
          typeof meta.filename === 'string' ? meta.filename : null,
          typeof meta.mimeType === 'string' ? meta.mimeType : null,
          buffer.length,
          sha256,
          buffer,
          now
        ]
      });
    }

    for (let index = 0; index < matches.slice(0, 3).length; index++) {
      const match = matches[index];
      await tx.execute({
        sql: `INSERT INTO identification_matches (batch_id, rank, scientific_name, common_name, confidence, edibility, psychedelic, raw_json, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          batchId,
          index + 1,
          match.scientificName || null,
          match.commonName || null,
          Number.isFinite(Number(match.score)) ? Number(match.score) : null,
          match.edible || null,
          match.psychedelic || null,
          JSON.stringify(match || {}),
          now
        ]
      });
    }

    await tx.commit();
  } catch (err) {
    await tx.rollback();
    throw err;
  }

  return batchId;
}

async function listUserUploads(userId, limit = 20) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 20));
  const batchResult = await client.execute({
    sql: `SELECT id, created_at, image_count, primary_match, primary_confidence, mixed_species, consistency_message, user_story
          FROM upload_batches WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`,
    args: [Number(userId), safeLimit]
  });

  const uploads = [];
  for (const batch of batchResult.rows) {
    const previewResult = await client.execute({
      sql: 'SELECT id, role, filename, mime_type FROM upload_images WHERE batch_id = ? ORDER BY id ASC LIMIT 4',
      args: [batch.id]
    });

    const previewImages = previewResult.rows.map((row) => ({
      id: Number(row.id),
      role: row.role || 'extra',
      filename: row.filename || '',
      mimeType: row.mime_type || 'image/jpeg',
      previewUrl: `/api/uploads/${batch.id}/cover-image`
    }));
    const hasCover = previewImages.length > 0;

    const matchResult = await client.execute({
      sql: 'SELECT rank, scientific_name, common_name, confidence FROM identification_matches WHERE batch_id = ? ORDER BY rank ASC',
      args: [batch.id]
    });

    uploads.push({
      id: batch.id,
      createdAt: batch.created_at,
      imageCount: Number(batch.image_count),
      primaryMatch: batch.primary_match,
      primaryConfidence: batch.primary_confidence !== null ? Number(batch.primary_confidence) : null,
      mixedSpecies: Boolean(batch.mixed_species),
      consistencyMessage: batch.consistency_message,
      userStory: batch.user_story || null,
      coverImageUrl: hasCover ? `/api/uploads/${batch.id}/cover-image` : '',
      coverFileName: previewImages[0]?.filename || '',
      previewImages,
      topMatches: matchResult.rows.map((m) => ({
        rank: Number(m.rank),
        scientificName: m.scientific_name,
        commonName: m.common_name,
        confidence: m.confidence !== null ? Number(m.confidence) : null
      }))
    });
  }

  return uploads;
}

async function getUserUploadDetail(userId, uploadId) {
  const batchResult = await client.execute({
    sql: `SELECT id, created_at, image_count, primary_match, primary_confidence, mixed_species, consistency_message, user_story
          FROM upload_batches WHERE id = ? AND user_id = ? LIMIT 1`,
    args: [uploadId, Number(userId)]
  });
  const batch = batchResult.rows[0];
  if (!batch) return null;

  const imgResult = await client.execute({
    sql: 'SELECT id, role, filename, mime_type, bytes, created_at FROM upload_images WHERE batch_id = ? ORDER BY id ASC',
    args: [uploadId]
  });

  const images = imgResult.rows.map((row) => ({
    id: Number(row.id),
    role: row.role || 'extra',
    filename: row.filename || '',
    mimeType: row.mime_type || 'image/jpeg',
    bytes: Number(row.bytes),
    createdAt: row.created_at,
    previewUrl: `/api/images/${Number(row.id)}`
  }));

  const matchResult = await client.execute({
    sql: 'SELECT rank, scientific_name, common_name, confidence, edibility, psychedelic, raw_json FROM identification_matches WHERE batch_id = ? ORDER BY rank ASC',
    args: [uploadId]
  });

  const matches = matchResult.rows.map((row) => {
    let parsed = null;
    try { parsed = row.raw_json ? JSON.parse(row.raw_json) : null; } catch { parsed = null; }
    if (parsed && typeof parsed === 'object') return parsed;
    return {
      scientificName: row.scientific_name || 'Unknown species',
      commonName: row.common_name || row.scientific_name || 'Unknown species',
      score: row.confidence !== null ? Number(row.confidence) : 0,
      edible: row.edibility || 'Edibility Unknown',
      psychedelic: row.psychedelic || 'Psychoactivity Unknown',
      traits: [],
      whyMatch: [],
      caution: 'Do not consume without local expert verification.'
    };
  });

  return {
    id: batch.id,
    createdAt: batch.created_at,
    imageCount: Number(batch.image_count),
    primaryMatch: batch.primary_match,
    primaryConfidence: batch.primary_confidence !== null ? Number(batch.primary_confidence) : null,
    mixedSpecies: Boolean(batch.mixed_species),
    consistencyMessage: batch.consistency_message,
    userStory: batch.user_story || null,
    images,
    matches
  };
}

async function trackEvent({ event, userId, metadata, ip, userAgent }) {
  const now = nowIso();
  const result = await client.execute({
    sql: `INSERT INTO analytics_events (event, user_id, metadata, ip, country, city, user_agent, created_at)
          VALUES (?, ?, ?, ?, null, null, ?, ?)`,
    args: [event, userId ? Number(userId) : null, metadata ? JSON.stringify(metadata) : null, ip || null, userAgent || null, now]
  });
  return Number(result.lastInsertRowid);
}

async function updateEventGeo(id, country, city, lat, lon) {
  await client.execute({
    sql: 'UPDATE analytics_events SET country = ?, city = ?, lat = ?, lon = ? WHERE id = ?',
    args: [country || null, city || null, lat || null, lon || null, Number(id)]
  });
}

// ─── Internal traffic: owner, family, staff and test accounts ───────────────
// Admin numbers count real users only. An account is internal if its email is in ADMIN_EMAILS or
// INTERNAL_EMAILS, is an @orangutany.com address, is one of the owner's addresses, or looks like a
// test address. Every IP an internal account has used is internal too, which also drops the same
// people's logged-out visits. Refreshed at most every 5 minutes.
const INTERNAL_EMAILS = new Set([...(process.env.ADMIN_EMAILS || '').split(','), ...(process.env.INTERNAL_EMAILS || '').split(',')]
  .map(e => e.trim().toLowerCase()).filter(Boolean));

function isInternalEmail(email) {
  const e = String(email || '').trim().toLowerCase();
  if (!e) return false;
  if (INTERNAL_EMAILS.has(e)) return true;
  const at = e.lastIndexOf('@');
  const local = e.slice(0, at), domain = e.slice(at + 1);
  if (domain === 'orangutany.com') return true;
  // Owner and family: any address with the family name, and the family company's addresses.
  // Owner's rule (Dec 19 2026): owner and spouse first-name addresses are internal, even if that drops
  // a stranger with the same first name. Other family members are real users and stay counted.
  if (/puja|varun|^vvaid/.test(local)) return true;
  if (/nomadicshepherd/.test(local) || /(^|\.)nomadicshepherd\.com$/.test(domain)) return true;
  if (/(^|\.)(example\.(com|org|net)|example|test|invalid|localhost)$/.test(domain) || /fake-domain|mailinator/.test(domain)) return true;
  if (/(^|[._+-])(test|tester|testing|qa|e2e)([._+-]|\d|$)/.test(local)) return true;
  return false;
}

let internalRefreshedAt = 0;
async function refreshInternal(force = false) {
  if (!force && Date.now() - internalRefreshedAt < 5 * 60e3) return;
  internalRefreshedAt = Date.now();
  try {
    const users = (await client.execute('SELECT id, email FROM users')).rows;
    const ids = users.filter(u => isInternalEmail(u.email)).map(u => Number(u.id)).filter(Number.isInteger);
    await client.execute(`UPDATE users SET is_internal = CASE WHEN id IN (${ids.length ? ids.join(',') : '-1'}) THEN 1 ELSE 0 END`);
    for (const table of ['sessions', 'analytics_events']) {
      await client.execute(`INSERT OR IGNORE INTO internal_ips (ip, first_seen)
        SELECT DISTINCT ip, datetime('now') FROM ${table}
        WHERE ip IS NOT NULL AND ip != '' AND user_id IN (SELECT id FROM users WHERE is_internal = 1)`);
    }
  } catch (err) {
    internalRefreshedAt = 0;
    console.error('refreshInternal failed:', err.message);
  }
}
const REAL_USER = (col) => `(${col} IS NULL OR ${col} NOT IN (SELECT id FROM users WHERE is_internal = 1))`;
const REAL_IP = (col) => `(${col} IS NULL OR ${col} NOT IN (SELECT ip FROM internal_ips))`;
const REAL_EVENT = (alias = '') => `${REAL_USER(alias + 'user_id')} AND ${REAL_IP(alias + 'ip')}`;

async function getAnalyticsSummary() {
  await refreshInternal();
  const result = await client.execute(`
    SELECT
      (SELECT COUNT(*) FROM users WHERE is_internal = 0) AS totalUsers,
      (SELECT COUNT(*) FROM upload_batches WHERE ${REAL_USER('user_id')}) AS totalScans,
      (SELECT COUNT(*) FROM upload_batches WHERE created_at >= date('now', '-1 day') AND ${REAL_USER('user_id')}) AS scansToday,
      (SELECT COUNT(DISTINCT ip) FROM analytics_events WHERE created_at >= date('now', '-7 days') AND ${REAL_EVENT()}) AS uniqueVisitors7d
  `);
  const row = result.rows[0];
  if (!row) return {};
  return {
    totalUsers: Number(row.totalUsers),
    totalScans: Number(row.totalScans),
    scansToday: Number(row.scansToday),
    uniqueVisitors7d: Number(row.uniqueVisitors7d)
  };
}

async function getRecentEvents(limit = 50) {
  await refreshInternal();
  const result = await client.execute({
    sql: `SELECT e.id, e.event, e.user_id, u.name AS user_name, u.email AS user_email, e.metadata, e.ip, e.country, e.city, e.user_agent, e.created_at
          FROM analytics_events e
          LEFT JOIN users u ON u.id = e.user_id
          WHERE ${REAL_EVENT('e.')}
          ORDER BY e.created_at DESC LIMIT ?`,
    args: [Math.min(Number(limit), 200)]
  });
  const events = result.rows.map(r => ({ ...r, id: Number(r.id), user_id: r.user_id !== null ? Number(r.user_id) : null }));
  if (!events.length) return events;
  // Newest first, so the cap can only cut the oldest part of the look-back, never the visits listed.
  const views = await client.execute({
    sql: `SELECT id, ip, user_agent, created_at FROM analytics_events
          WHERE event IN ('page_view','guide_view') AND user_id IS NULL AND created_at >= ? ORDER BY created_at DESC LIMIT 5000`,
    args: [new Date(eventTime(events[events.length - 1].created_at) - 864e5).toISOString().slice(0, 10)]
  });
  const bursts = findBursts(views.rows);
  return events.map(e => ({ ...e, visitor: visitorKind(e), burst: bursts.has(e.id) }));
}

// Stored times are UTC, with or without the "T...Z".
function eventTime(t) {
  const s = String(t).replace(' ', 'T');
  return Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z');
}

// The network an address belongs to, and who counts as one visitor there. IPv4: first two parts, and
// the full address. IPv6: first two groups, and the first four, because one phone or home changes the
// rest of its IPv6 address by itself.
function ipParts(ip) {
  const s = String(ip || '').trim().toLowerCase().replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/, '');
  const kind = isIP(s);
  if (kind === 4) return { net: s.split('.').slice(0, 2).join('.'), who: s };
  if (kind !== 6 || s.includes('%') || s.includes('.')) return null;
  const [head, tail] = s.split('::').map(p => (p ? p.split(':') : []));
  const g = (tail ? [...head, ...Array(8 - head.length - tail.length).fill('0'), ...tail] : head).map(x => parseInt(x, 16).toString(16));
  return { net: g.slice(0, 2).join(':'), who: g.slice(0, 4).join(':') };
}

function burstKey(e) {
  const ip = ipParts(e.ip);
  return ip && e.user_agent ? ip.net + '|' + e.user_agent : null;
}

// Some bots pose as a normal browser but arrive as a burst: one identical browser from 5 or more
// addresses on one network within 10 minutes. Returns the ids of the visits inside such a burst only.
// People on one phone or office network can look the same, so this is a mark on the admin page and
// not a verdict: it changes no count and blocks nobody.
function findBursts(views) {
  const groups = new Map();
  for (const v of views) {
    const key = burstKey(v);
    if (!key || !Number.isFinite(eventTime(v.created_at))) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ id: Number(v.id), who: ipParts(v.ip).who, t: eventTime(v.created_at) });
  }
  const ids = new Set();
  for (const list of groups.values()) {
    if (list.length < 5) continue;
    list.sort((a, b) => a.t - b.t);
    const inWindow = new Map(); let marked = 0;
    for (let from = 0, to = 0; to < list.length; to++) {
      inWindow.set(list[to].who, (inWindow.get(list[to].who) || 0) + 1);
      while (list[to].t - list[from].t > 6e5) {
        const n = inWindow.get(list[from].who) - 1;
        if (n) inWindow.set(list[from].who, n); else inWindow.delete(list[from].who);
        from++;
      }
      if (inWindow.size < 5) continue;
      for (marked = Math.max(marked, from); marked <= to; marked++) ids.add(list[marked].id);
    }
  }
  return ids;
}

// What the visit itself tells us. A browser name can be faked, so "browser" is never proof of a person.
function visitorKind(e) {
  if (e.user_id !== null && e.user_id !== undefined) return 'signed_in';
  return classifyUA(e.user_agent) === 'bot' ? 'bot' : classifyUA(e.user_agent) === 'browser' ? 'browser' : 'unknown';
}

async function getScansByDay(days = 30) {
  await refreshInternal();
  const result = await client.execute({
    sql: `SELECT date(created_at) AS day, COUNT(*) AS count FROM upload_batches
          WHERE ${REAL_USER('user_id')} AND created_at >= date('now', ? || ' days') GROUP BY day ORDER BY day`,
    args: [String(-Math.abs(days))]
  });
  return result.rows.map(r => ({ day: r.day, count: Number(r.count) }));
}

async function getSignupsByDay(days = 30) {
  await refreshInternal();
  const result = await client.execute({
    sql: `SELECT date(created_at) AS day, COUNT(*) AS count FROM users
          WHERE is_internal = 0 AND created_at >= date('now', ? || ' days') GROUP BY day ORDER BY day`,
    args: [String(-Math.abs(days))]
  });
  return result.rows.map(r => ({ day: r.day, count: Number(r.count) }));
}

async function getTopSpecies(days = 30) {
  await refreshInternal();
  const result = await client.execute({
    sql: `SELECT primary_match AS species, COUNT(*) AS count FROM upload_batches
          WHERE primary_match IS NOT NULL AND ${REAL_USER('user_id')} AND created_at >= date('now', ? || ' days')
          GROUP BY primary_match ORDER BY count DESC LIMIT 10`,
    args: [String(-Math.abs(days))]
  });
  return result.rows.map(r => ({ species: r.species, count: Number(r.count) }));
}

// Calendar day in Toronto (the owner's time zone) for a stored UTC time. Accepts "2026-12-22T05" or longer.
const TORONTO_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit' });
function torontoDay(utc) {
  return TORONTO_DAY.format(new Date(`${String(utc).slice(0, 13).replace(' ', 'T')}:00:00Z`));
}

function addCalendarDays(day, n) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Page views per Toronto day, internal visits left out, split by what the browser said it was:
//   count = known browsers, other = unrecognised or empty, bots = known bots. "Browser" is not proof of a person.
// Grouped by UTC hour in SQL, because SQLite has no time zones; Toronto is always a whole number of hours from UTC.
async function getPageViewsByDay(days = 30, now = new Date()) {
  await refreshInternal();
  const span = Math.min(Math.max(Math.abs(Number(days)) || 30, 1), 365);
  const today = torontoDay(now.toISOString());
  const firstDay = addCalendarDays(today, -(span - 1));
  const result = await client.execute({
    sql: `SELECT substr(created_at, 1, 13) AS hour, user_agent, COUNT(*) AS count FROM analytics_events
          WHERE event = 'page_view' AND ${REAL_EVENT()} AND created_at >= ?
          GROUP BY hour, user_agent`,
    args: [firstDay]
  });
  const byDay = new Map();
  for (const r of result.rows) {
    const day = torontoDay(r.hour);
    if (day < firstDay || day > today) continue;
    if (!byDay.has(day)) byDay.set(day, { day, count: 0, other: 0, bots: 0 });
    const type = classifyUA(r.user_agent);
    byDay.get(day)[type === 'browser' ? 'count' : type === 'bot' ? 'bots' : 'other'] += Number(r.count);
  }
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
}

async function getEventFunnel(days = 30) {
  await refreshInternal();
  const result = await client.execute({
    sql: `SELECT event, COUNT(*) AS count FROM analytics_events
          WHERE event IN ('page_view','signup','login','scan') AND ${REAL_EVENT()}
            AND created_at >= date('now', ? || ' days')
          GROUP BY event`,
    args: [String(-Math.abs(days))]
  });
  const map = Object.fromEntries(result.rows.map(r => [r.event, Number(r.count)]));
  return {
    pageViews: map.page_view || 0,
    signups: map.signup || 0,
    logins: map.login || 0,
    scans: map.scan || 0
  };
}

// Feature usage for the admin page: which parts of the app and guide get used, by how many people.
// Excludes bots (user agent), admin accounts, and any IP an admin account used in the window.
function featureName(event, meta) {
  const m = meta || {};
  const page = String(m.page || '');
  if (event === 'scan') return ['App', 'Scan completed'];
  if (event === 'scan_quota_exceeded') return ['App', 'Scan blocked: out of free scans'];
  if (event === 'signup') return ['Account', 'Sign up'];
  if (event === 'login') return ['Account', 'Log in'];
  if (event === 'share_card') return ['App', 'Share card'];
  if (event === 'button_click') {
    const b = String(m.button || '');
    if (b === 'analyze') return ['App', 'Scan started (Analyze)'];
    if (b === 'view_scan') return ['App', 'Open a past scan'];
    if (b === 'share_result') return ['App', 'Share a result'];
    if (b === 'in_season_region') return ['App', 'In season: change region'];
    if (b === 'upgrade') return ['Money', m.plan === 'lifetime' ? 'Choose Pro Lifetime' : m.plan === 'monthly' ? 'Choose Pro Monthly' : 'Upgrade button'];
    if (b === 'guide_link') {
      const sec = { result_guide: 'Scan result → guide page', result_lookalike: 'Scan result → look-alike page', home_in_season: 'Home In season → guide', home_confusions: 'Home Confusions → guide', home_learn: 'Home Learn → guide' }[m.section];
      return ['App', sec || 'Other link → guide'];
    }
    return ['App', 'Click: ' + b.slice(0, 30)];
  }
  if (event === 'page_view') {
    if (page === '/' || page === '') return ['App', 'Home page'];
    if (page === '/upgrade') return ['Money', 'Upgrade page'];
    if (page.startsWith('/account/billing')) return ['Money', 'Billing page'];
    if (page === '/learn') return ['App', 'Learn hub'];
    if (page.startsWith('/learn/')) return ['App', 'Learn article'];
    if (['/about', '/privacy', '/terms', '/refund', '/resources'].includes(page)) return ['App', 'Info pages'];
    return ['App', 'Other page'];
  }
  if (event === 'guide_view') {
    const sec = String(m.section || 'other');
    const names = { home: 'Guide home', mushrooms: 'Guide species page', compare: 'Guide compare page', articles: 'Guide article', library: 'Guide library', authors: 'Guide authors', identify: 'Guide identify tool', other: 'Guide other page' };
    return ['Guide', names[sec] || 'Guide other page'];
  }
  if (event === 'guide_click') {
    const t = String(m.target || 'other');
    return ['Guide', t === 'scan' ? 'Guide → free scan click' : t === 'upgrade' ? 'Guide → Pro click' : 'Guide → app link'];
  }
  return null;
}

async function getFeatureUsage(days = 30) {
  await refreshInternal();
  const d = Math.min(Math.max(Number(days) || 30, 1), 365);
  const admins = (await client.execute('SELECT id FROM users WHERE is_internal = 1')).rows.map(r => Number(r.id));
  const knownIps = new Set((await client.execute('SELECT ip FROM internal_ips')).rows.map(r => r.ip));
  const rows = (await client.execute({
    sql: `SELECT event, user_id, metadata, ip, user_agent, created_at FROM analytics_events WHERE created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ? || ' days')`,
    args: [String(-d)]
  })).rows;
  const adminIps = new Set([...knownIps, ...rows.filter(r => r.user_id != null && admins.includes(Number(r.user_id)) && r.ip).map(r => r.ip)]);
  const now = Date.now(), wk = 7 * 864e5;
  const agg = new Map(); let excludedBots = 0, excludedAdmin = 0;
  for (const r of rows) {
    if (BOT_PATTERNS.some(p => p.test(r.user_agent || ''))) { excludedBots++; continue; }
    if ((r.user_id != null && admins.includes(Number(r.user_id))) || (r.ip && adminIps.has(r.ip))) { excludedAdmin++; continue; }
    let meta = null; try { meta = r.metadata ? JSON.parse(r.metadata) : null; } catch { meta = null; }
    const f = featureName(r.event, meta);
    if (!f) continue;
    const key = f.join('|');
    if (!agg.has(key)) agg.set(key, { group: f[0], feature: f[1], uses: 0, people: new Set(), last7: 0, prev7: 0 });
    const a = agg.get(key);
    a.uses++; if (r.ip) a.people.add(r.ip);
    const t = Date.parse(String(r.created_at).replace(' ', 'T') + (String(r.created_at).endsWith('Z') ? '' : 'Z'));
    if (now - t < wk) a.last7++; else if (now - t < 2 * wk) a.prev7++;
  }
  const features = [...agg.values()].map(a => ({ ...a, people: a.people.size })).sort((x, y) => y.uses - x.uses);
  return { days: d, features, excludedBots, excludedAdmin };
}

async function getGeoBreakdown(days = 30) {
  await refreshInternal();
  const result = await client.execute({
    sql: `SELECT country, city, user_agent, COUNT(*) AS count FROM analytics_events
          WHERE country IS NOT NULL AND ${REAL_EVENT()} AND created_at >= date('now', ? || ' days')
          GROUP BY country, city, user_agent`,
    args: [String(-Math.abs(days))]
  });
  // Known bots are left out: most "US" activity was Meta's crawler in its data-centre towns.
  const places = new Map();
  for (const r of result.rows) {
    if (classifyUA(r.user_agent) === 'bot') continue;
    const key = JSON.stringify([r.country, r.city]);
    if (!places.has(key)) places.set(key, { country: r.country, city: r.city, count: 0 });
    places.get(key).count += Number(r.count);
  }
  return [...places.values()].sort((a, b) => b.count - a.count || String(a.country).localeCompare(b.country) || String(a.city).localeCompare(b.city)).slice(0, 50); // ties in a fixed order
}

const BOT_PATTERNS = [
  /bot\b/i, /crawl/i, /spider/i, /slurp/i, /scraper/i,
  /googlebot/i, /bingbot/i, /yandexbot/i, /duckduckbot/i, /baiduspider/i,
  /facebookexternalhit/i, /twitterbot/i, /linkedinbot/i, /whatsapp/i,
  /applebot/i, /semrushbot/i, /ahrefsbot/i, /dotbot/i, /mj12bot/i,
  /bytespider/i, /petalbot/i, /dataprovider/i, /gptbot/i, /claude-web/i,
  /anthropic-ai/i, /ccbot/i, /python-requests/i, /go-http-client/i,
  /curl\//i, /wget\//i, /axios\//i, /node-fetch/i, /java\//i,
  /okhttp/i, /libwww/i, /scrapy/i, /httpclient/i
];

function classifyUA(ua) {
  if (!ua) return 'unknown';
  for (const pat of BOT_PATTERNS) {
    if (pat.test(ua)) return 'bot';
  }
  if (/Chrome|Firefox|Safari|Edge|Opera|OPR/i.test(ua)) return 'browser';
  return 'other';
}

async function getVisitorBreakdown(days = 30) {
  await refreshInternal();
  const result = await client.execute({
    sql: `SELECT ip, user_agent, country, city,
            COUNT(*) AS hits,
            MIN(created_at) AS first_seen,
            MAX(created_at) AS last_seen,
            SUM(CASE WHEN event = 'scan' THEN 1 ELSE 0 END) AS scans
          FROM analytics_events
          WHERE ${REAL_EVENT()} AND created_at >= date('now', ? || ' days')
          GROUP BY ip, user_agent
          ORDER BY hits DESC LIMIT 200`,
    args: [String(-Math.abs(days))]
  });
  return result.rows.map(r => ({
    ip: r.ip,
    userAgent: r.user_agent,
    country: r.country,
    city: r.city,
    hits: Number(r.hits),
    scans: Number(r.scans),
    firstSeen: r.first_seen,
    lastSeen: r.last_seen,
    type: classifyUA(r.user_agent)
  }));
}

async function listAllUsers(limit = 100) {
  await refreshInternal();
  const result = await client.execute({
    sql: 'SELECT id, email, name, email_verified, tier, created_at, updated_at FROM users WHERE is_internal = 0 ORDER BY created_at DESC LIMIT ?',
    args: [Math.min(Number(limit), 500)]
  });
  return result.rows.map(r => ({ ...r, id: Number(r.id) }));
}

async function getUserScanStats() {
  await refreshInternal();
  const result = await client.execute(`
    SELECT u.id, u.email, u.name, u.tier,
           COUNT(ub.id) AS total_scans,
           MAX(ub.created_at) AS last_scan_at,
           u.created_at AS signed_up_at,
           (SELECT ae.country FROM analytics_events ae WHERE ae.user_id = u.id AND ae.country IS NOT NULL ORDER BY ae.created_at DESC LIMIT 1) AS country
    FROM users u
    LEFT JOIN upload_batches ub ON ub.user_id = u.id
    WHERE u.is_internal = 0
    GROUP BY u.id
    ORDER BY total_scans DESC
  `);
  return result.rows.map(r => ({
    id: Number(r.id),
    email: r.email,
    name: r.name || '',
    tier: r.tier || 'free',
    totalScans: Number(r.total_scans),
    lastScanAt: r.last_scan_at || null,
    signedUpAt: r.signed_up_at,
    country: r.country || null,
  }));
}

async function createPasswordResetToken({ userId, token, expiresAt }) {
  await client.execute({
    sql: `INSERT INTO password_reset_tokens (user_id, token, expires_at, created_at)
          VALUES (?, ?, ?, ?)`,
    args: [Number(userId), token, expiresAt, nowIso()]
  });
}

async function findValidResetToken(token) {
  const result = await client.execute({
    sql: `SELECT rt.*, u.email, u.name FROM password_reset_tokens rt
          JOIN users u ON u.id = rt.user_id
          WHERE rt.token = ? AND rt.used = 0 AND rt.expires_at > ?`,
    args: [token, nowIso()]
  });
  if (!result.rows[0]) return null;
  const row = result.rows[0];
  return { ...row, id: Number(row.id), user_id: Number(row.user_id) };
}

async function markResetTokenUsed(id) {
  await client.execute({
    sql: 'UPDATE password_reset_tokens SET used = 1 WHERE id = ?',
    args: [Number(id)]
  });
}

async function updateUserPassword({ userId, passwordHash, passwordSalt }) {
  await client.execute({
    sql: 'UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?',
    args: [passwordHash, passwordSalt, nowIso(), Number(userId)]
  });
}

async function deleteUserSessions(userId) {
  await client.execute({
    sql: 'DELETE FROM sessions WHERE user_id = ?',
    args: [Number(userId)]
  });
}

async function deleteExpiredResetTokens() {
  await client.execute({
    sql: 'DELETE FROM password_reset_tokens WHERE expires_at < ? OR used = 1',
    args: [nowIso()]
  });
}

function todayDateStr() {
  return new Date().toISOString().slice(0, 10);
}

async function checkAnonQuota(ip) {
  const result = await client.execute({
    sql: 'SELECT count FROM scan_quotas WHERE ip = ?',
    args: [ip]
  });
  const used = result.rows[0] ? Number(result.rows[0].count) : 0;
  return { used, limit: ANON_SCAN_LIMIT, exceeded: used >= ANON_SCAN_LIMIT };
}

async function recordAnonScan(ip) {
  await client.execute({
    sql: `INSERT INTO scan_quotas (ip, count, first_scan_at) VALUES (?, 1, ?)
          ON CONFLICT(ip) DO UPDATE SET count = count + 1`,
    args: [ip, nowIso()]
  });
}

// ─── Scan credit safety ──────────────────────────────────────────────────────
// Every reservation is a single atomic statement: the row only moves when it is
// still under the limit, so simultaneous requests cannot slip past a check.

async function reserveAnonKey(key, limit) {
  const result = await client.execute({
    sql: `INSERT INTO scan_quotas (ip, count, first_scan_at) VALUES (?, 1, ?)
          ON CONFLICT(ip) DO UPDATE SET count = count + 1 WHERE count < ?
          RETURNING count`,
    args: [key, nowIso(), limit]
  });
  return result.rows.length > 0 && limit > 0;
}

async function releaseAnonKey(key) {
  await client.execute({
    sql: 'UPDATE scan_quotas SET count = count - 1 WHERE ip = ? AND count > 0',
    args: [key]
  });
}

/** Max used across all keys (IP, device ids) for a not-signed-up visitor. */
async function checkAnonQuotaKeys(keys) {
  let used = 0;
  for (const key of keys) {
    const r = await client.execute({ sql: 'SELECT count FROM scan_quotas WHERE ip = ?', args: [key] });
    if (r.rows[0]) used = Math.max(used, Number(r.rows[0].count));
  }
  const capReached = await isAnonDailyCapReached();
  return { used, limit: ANON_SCAN_LIMIT, exceeded: used >= ANON_SCAN_LIMIT || capReached, capReached };
}

/**
 * Reserve one not-signed-up scan on every key AND the combined daily budget.
 * Returns { ok, reason }; on failure nothing stays reserved.
 */
async function reserveAnonScan(keys, { limit = ANON_SCAN_LIMIT, dailyCap = ANON_DAILY_CAP } = {}) {
  const taken = [];
  for (const key of keys) {
    if (!(await reserveAnonKey(key, limit))) {
      for (const k of taken) await releaseAnonKey(k);
      return { ok: false, reason: 'limit' };
    }
    taken.push(key);
  }
  const day = todayDateStr();
  const capRes = await client.execute({
    sql: `INSERT INTO kindwise_usage (day, tier, scans, calls) VALUES (?, 'anonymous', 1, 0)
          ON CONFLICT(day, tier) DO UPDATE SET scans = scans + 1 WHERE scans < ?
          RETURNING scans`,
    args: [day, dailyCap]
  });
  if (!capRes.rows.length || dailyCap <= 0) {
    if (capRes.rows.length) await client.execute({ sql: `UPDATE kindwise_usage SET scans = scans - 1 WHERE day = ? AND tier = 'anonymous' AND scans > 0`, args: [day] });
    for (const k of taken) await releaseAnonKey(k);
    return { ok: false, reason: 'daily_cap' };
  }
  return { ok: true, reason: null, keys: taken, day };
}

async function releaseAnonScan(reservation) {
  if (!reservation?.ok) return;
  for (const k of reservation.keys) await releaseAnonKey(k);
  await client.execute({
    sql: `UPDATE kindwise_usage SET scans = scans - 1 WHERE day = ? AND tier = 'anonymous' AND scans > 0`,
    args: [reservation.day]
  });
}

async function isAnonDailyCapReached(dailyCap = ANON_DAILY_CAP) {
  const r = await client.execute({
    sql: `SELECT scans FROM kindwise_usage WHERE day = ? AND tier = 'anonymous'`,
    args: [todayDateStr()]
  });
  return (r.rows[0] ? Number(r.rows[0].scans) : 0) >= dailyCap;
}

/** Atomically take one of a signed-in user's daily scans. */
async function reserveUserScan(userId, limit) {
  const today = todayDateStr();
  const result = await client.execute({
    sql: `UPDATE users
          SET scans_today = CASE WHEN scans_today_date = ? THEN scans_today + 1 ELSE 1 END,
              scans_today_date = ?
          WHERE id = ? AND (scans_today_date IS NULL OR scans_today_date != ? OR scans_today < ?)
          RETURNING scans_today`,
    args: [today, today, Number(userId), today, limit]
  });
  return result.rows.length > 0 && limit > 0 ? { ok: true, day: today } : { ok: false };
}

async function releaseUserScan(userId, reservation) {
  if (!reservation?.ok) return;
  await client.execute({
    sql: 'UPDATE users SET scans_today = scans_today - 1 WHERE id = ? AND scans_today_date = ? AND scans_today > 0',
    args: [Number(userId), reservation.day]
  });
}

/** Count paid identification requests (and completed scans for signed-in tiers). */
async function recordKindwiseUsage(tier, { calls = 0, scans = 0 } = {}) {
  await client.execute({
    sql: `INSERT INTO kindwise_usage (day, tier, scans, calls) VALUES (?, ?, ?, ?)
          ON CONFLICT(day, tier) DO UPDATE SET scans = scans + excluded.scans, calls = calls + excluded.calls`,
    args: [todayDateStr(), tier, scans, calls]
  });
}

async function getKindwiseUsage() {
  const today = todayDateStr();
  const month = today.slice(0, 7);
  const r = await client.execute({
    sql: `SELECT tier,
                 SUM(CASE WHEN day = ? THEN calls ELSE 0 END) AS calls_today,
                 SUM(CASE WHEN day = ? THEN scans ELSE 0 END) AS scans_today,
                 SUM(calls) AS calls_month, SUM(scans) AS scans_month
          FROM kindwise_usage WHERE substr(day, 1, 7) = ? GROUP BY tier`,
    args: [today, today, month]
  });
  return {
    anonDailyCap: ANON_DAILY_CAP,
    tiers: r.rows.map((x) => ({
      tier: x.tier,
      callsToday: Number(x.calls_today || 0),
      scansToday: Number(x.scans_today || 0),
      callsMonth: Number(x.calls_month || 0),
      scansMonth: Number(x.scans_month || 0)
    }))
  };
}

async function checkUserQuota(userId) {
  const result = await client.execute({
    sql: 'SELECT scans_today, scans_today_date, tier FROM users WHERE id = ?',
    args: [Number(userId)]
  });
  const row = result.rows[0];
  if (!row) return { used: 0, limit: FREE_SCAN_LIMIT, exceeded: false, resetsAt: null };
  const tier = row.tier || 'free';
  const isPro = tier === 'pro' || tier === 'pro_lifetime';
  const dailyLimit = isPro ? PRO_SCAN_DAILY_LIMIT : FREE_SCAN_LIMIT;
  const today = todayDateStr();
  const used = row.scans_today_date === today ? Number(row.scans_today) : 0;
  const tomorrow = new Date();
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  tomorrow.setUTCHours(0, 0, 0, 0);
  return { used, limit: dailyLimit, exceeded: used >= dailyLimit, resetsAt: tomorrow.toISOString() };
}

async function recordUserScan(userId) {
  const today = todayDateStr();
  const result = await client.execute({
    sql: 'SELECT scans_today, scans_today_date FROM users WHERE id = ?',
    args: [Number(userId)]
  });
  const row = result.rows[0];
  if (row && row.scans_today_date === today) {
    await client.execute({
      sql: 'UPDATE users SET scans_today = scans_today + 1, scans_today_date = ? WHERE id = ?',
      args: [today, Number(userId)]
    });
  } else {
    await client.execute({
      sql: 'UPDATE users SET scans_today = 1, scans_today_date = ? WHERE id = ?',
      args: [today, Number(userId)]
    });
  }
}

async function updateUploadStory({ uploadId, userId, story }) {
  await client.execute({
    sql: 'UPDATE upload_batches SET user_story = ? WHERE id = ? AND user_id = ?',
    args: [story || null, uploadId, Number(userId)]
  });
}

async function cleanExpiredAnonQuotas() {
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  await client.execute({
    sql: 'DELETE FROM scan_quotas WHERE first_scan_at < ?',
    args: [cutoff]
  });
}

async function insertFeedback({ userId, email, name, message, alsoEmail, ip }) {
  await client.execute({
    sql: `INSERT INTO feedback (user_id, email, name, message, also_email, ip)
          VALUES (?, ?, ?, ?, ?, ?)`,
    args: [userId ? Number(userId) : null, email || null, name || null, message, alsoEmail ? 1 : 0, ip || null]
  });
}

async function listFeedback(limit = 100) {
  await refreshInternal();
  const result = await client.execute({
    sql: `SELECT f.*, u.email as user_email, u.name as user_name
          FROM feedback f
          LEFT JOIN users u ON u.id = f.user_id
          WHERE ${REAL_USER('f.user_id')} AND ${REAL_IP('f.ip')}
          ORDER BY f.created_at DESC LIMIT ?`,
    args: [Math.min(Number(limit), 500)]
  });
  return result.rows.filter(r => !isInternalEmail(r.email) && !isInternalEmail(r.user_email)).map(r => ({ ...r, id: Number(r.id), user_id: r.user_id !== null ? Number(r.user_id) : null }));
}

async function getCoverImageBlob(batchId) {
  const result = await client.execute({
    sql: 'SELECT i.image_blob, i.mime_type, b.user_id AS owner_id FROM upload_images i JOIN upload_batches b ON b.id = i.batch_id WHERE i.batch_id = ? ORDER BY i.id ASC LIMIT 1',
    args: [batchId]
  });
  return result.rows[0] || null;
}

async function getImageBlob(imageId) {
  const result = await client.execute({
    sql: 'SELECT i.image_blob, i.mime_type, b.user_id AS owner_id FROM upload_images i JOIN upload_batches b ON b.id = i.batch_id WHERE i.id = ? LIMIT 1',
    args: [Number(imageId)]
  });
  return result.rows[0] || null;
}

// ─── Stripe / Payment ────────────────────────────────────────────────────────

async function setUserStripeCustomer(userId, stripeCustomerId) {
  await client.execute({
    sql: 'UPDATE users SET stripe_customer_id = ? WHERE id = ?',
    args: [stripeCustomerId, Number(userId)]
  });
}

async function setUserSubscription(userId, stripeSubscriptionId, tier, expiresAt) {
  await client.execute({
    sql: 'UPDATE users SET stripe_subscription_id = ?, tier = ?, membership_started_at = COALESCE(membership_started_at, ?), membership_expires_at = ?, updated_at = ? WHERE id = ?',
    args: [stripeSubscriptionId, tier, nowIso(), expiresAt || null, nowIso(), Number(userId)]
  });
}

async function downgradeUser(userId) {
  await client.execute({
    sql: "UPDATE users SET tier = 'free', stripe_subscription_id = NULL, updated_at = ? WHERE id = ?",
    args: [nowIso(), Number(userId)]
  });
}

async function findUserByStripeCustomerId(stripeCustomerId) {
  const result = await client.execute({
    sql: 'SELECT * FROM users WHERE stripe_customer_id = ?',
    args: [stripeCustomerId]
  });
  return result.rows[0] ? rowToUser(result.rows[0]) : null;
}

async function createPaymentRecord({ userId, stripeSubscriptionId, amountCents, currency, status, stripeSessionId }) {
  // Idempotency: skip if a payment with this Stripe session ID already exists
  if (stripeSessionId) {
    const existing = await client.execute({
      sql: 'SELECT id FROM payments WHERE stripe_session_id = ?',
      args: [stripeSessionId]
    });
    if (existing.rows.length > 0) {
      console.log(`[payments] Skipping duplicate payment record for session ${stripeSessionId}`);
      return;
    }
  }
  await client.execute({
    sql: 'INSERT INTO payments (user_id, stripe_subscription_id, amount_cents, currency, status, stripe_session_id) VALUES (?, ?, ?, ?, ?, ?)',
    args: [Number(userId), stripeSubscriptionId || null, amountCents, currency || 'usd', status, stripeSessionId || null]
  });
}

async function getRevenueStats() {
  await refreshInternal();
  const monthlySubs = await client.execute("SELECT COUNT(*) as count FROM users WHERE tier = 'pro' AND is_internal = 0");
  const lifetimeSubs = await client.execute("SELECT COUNT(*) as count FROM users WHERE tier = 'pro_lifetime' AND is_internal = 0");
  const rev = await client.execute(`SELECT COALESCE(SUM(amount_cents), 0) as total FROM payments WHERE ${REAL_USER('user_id')}`);
  const monthlyCount = Number(monthlySubs.rows[0]?.count || 0);
  const lifetimeCount = Number(lifetimeSubs.rows[0]?.count || 0);
  return {
    proSubscriptions: monthlyCount,
    lifetimeMembers: lifetimeCount,
    mrr: monthlyCount * 799,
    totalRevenue: Number(rev.rows[0]?.total || 0),
  };
}

// ─── Scan logging & Abuse detection ──────────────────────────────────────────

async function logScan(userId, ip) {
  await client.execute({
    sql: 'INSERT INTO scan_log (user_id, ip) VALUES (?, ?)',
    args: [userId ? Number(userId) : null, ip || null]
  });
}

async function countRecentScans(userId, ip, windowMinutes) {
  const cutoff = new Date(Date.now() - windowMinutes * 60 * 1000).toISOString();
  const result = await client.execute({
    sql: 'SELECT COUNT(*) as count FROM scan_log WHERE (user_id = ? OR ip = ?) AND created_at >= ?',
    args: [userId ? Number(userId) : null, ip || '', cutoff]
  });
  return Number(result.rows[0]?.count || 0);
}

async function countIpScansToday(ip) {
  const today = todayDateStr();
  const result = await client.execute({
    sql: "SELECT COUNT(*) as count FROM scan_log WHERE ip = ? AND created_at >= ?",
    args: [ip, today + 'T00:00:00.000Z']
  });
  return Number(result.rows[0]?.count || 0);
}

async function createAbuseFlag({ userId, ip, reason, metadata }) {
  await client.execute({
    sql: 'INSERT INTO abuse_flags (user_id, ip, reason, metadata) VALUES (?, ?, ?, ?)',
    args: [userId ? Number(userId) : null, ip || null, reason, metadata ? JSON.stringify(metadata) : null]
  });
}

async function listAbuseFlags(limit = 200) {
  const result = await client.execute({
    sql: `SELECT a.*, u.email as user_email FROM abuse_flags a
          LEFT JOIN users u ON u.id = a.user_id
          ORDER BY a.created_at DESC LIMIT ?`,
    args: [Math.min(Number(limit), 500)]
  });
  return result.rows.map(r => ({ ...r, id: Number(r.id), user_id: r.user_id !== null ? Number(r.user_id) : null }));
}

async function getUnresolvedAbuseFlagCount() {
  const result = await client.execute("SELECT COUNT(*) as count FROM abuse_flags WHERE resolved = 0");
  return Number(result.rows[0]?.count || 0);
}

async function resolveAbuseFlag(flagId, resolvedBy) {
  await client.execute({
    sql: 'UPDATE abuse_flags SET resolved = 1, resolved_by = ? WHERE id = ?',
    args: [resolvedBy ? Number(resolvedBy) : null, Number(flagId)]
  });
}

async function markAbuseFlagNotified(flagId) {
  await client.execute({
    sql: 'UPDATE abuse_flags SET notified = 1 WHERE id = ?',
    args: [Number(flagId)]
  });
}

async function suspendUser(userId) {
  await client.execute({
    sql: 'UPDATE users SET suspended = 1, updated_at = ? WHERE id = ?',
    args: [nowIso(), Number(userId)]
  });
}

async function unsuspendUser(userId) {
  await client.execute({
    sql: 'UPDATE users SET suspended = 0, updated_at = ? WHERE id = ?',
    args: [nowIso(), Number(userId)]
  });
}

async function isUserSuspended(userId) {
  const result = await client.execute({
    sql: 'SELECT suspended FROM users WHERE id = ?',
    args: [Number(userId)]
  });
  return Number(result.rows[0]?.suspended || 0) === 1;
}

async function checkAbusePatterns(userId, ip) {
  const flags = [];
  const hourlyCount = await countRecentScans(userId, ip, 60);
  if (hourlyCount >= HOURLY_SCAN_LIMIT) {
    flags.push({ reason: 'hourly_burst', metadata: { count: hourlyCount, limit: HOURLY_SCAN_LIMIT } });
  }
  const ipDaily = await countIpScansToday(ip);
  if (ipDaily >= IP_DAILY_SCAN_LIMIT) {
    flags.push({ reason: 'ip_daily_cap', metadata: { count: ipDaily, limit: IP_DAILY_SCAN_LIMIT } });
  }
  const twoHourCount = await countRecentScans(userId, ip, 120);
  if (twoHourCount >= ABUSE_FLAG_THRESHOLD) {
    flags.push({ reason: 'suspicious_velocity', metadata: { count: twoHourCount, window: '2h', threshold: ABUSE_FLAG_THRESHOLD } });
  }
  return flags;
}

// Immutable audit log — NEVER delete. 3-year minimum retention.
async function writeAuditLog({ eventType, userId, userEmail, details, ip }) {
  await client.execute({
    sql: 'INSERT INTO audit_log (event_type, user_id, user_email, details, ip) VALUES (?, ?, ?, ?, ?)',
    args: [eventType, userId ? Number(userId) : null, userEmail || null, typeof details === 'object' ? JSON.stringify(details) : (details || null), ip || null]
  });
}

async function getAuditLogs({ userId, eventType, limit = 100 } = {}) {
  let sql = 'SELECT * FROM audit_log WHERE 1=1';
  const args = [];
  if (userId) { sql += ' AND user_id = ?'; args.push(Number(userId)); }
  if (eventType) { sql += ' AND event_type = ?'; args.push(eventType); }
  sql += ' ORDER BY id DESC LIMIT ?';
  args.push(limit);
  const result = await client.execute({ sql, args });
  return result.rows;
}

async function addNewsletterSubscriber(email, name, country) {
  await dbReady;
  const now = nowIso();
  try {
    await client.execute({
      sql: `INSERT INTO newsletter_subscribers (email, name, country, subscribed_at) VALUES (?, ?, ?, ?)`,
      args: [email.toLowerCase().trim(), name || null, country || null, now]
    });
    return { success: true };
  } catch (err) {
    if (err.message && err.message.includes('UNIQUE')) {
      return { success: true, alreadySubscribed: true };
    }
    throw err;
  }
}

async function listNewsletterSubscribers() {
  await dbReady;
  const result = await client.execute(`SELECT id, email, name, country, subscribed_at, unsubscribed_at FROM newsletter_subscribers ORDER BY subscribed_at DESC`);
  return result.rows.filter(r => !isInternalEmail(r.email));
}

async function unsubscribeNewsletter(email) {
  await dbReady;
  const result = await client.execute({
    sql: `UPDATE newsletter_subscribers SET unsubscribed_at = ? WHERE email = ? AND unsubscribed_at IS NULL`,
    args: [nowIso(), email.toLowerCase().trim()]
  });
  return { success: result.rowsAffected > 0 };
}

async function getNewsletterStats() {
  await dbReady;
  const rows = (await client.execute(`SELECT email FROM newsletter_subscribers WHERE unsubscribed_at IS NULL`)).rows;
  return { activeSubscribers: rows.filter(r => !isInternalEmail(r.email)).length };
}

async function getAdminScanGallery(limit = 200) {
  await refreshInternal();
  const batches = await client.execute({
    sql: `SELECT b.id, b.user_id, b.created_at, b.image_count, b.primary_match, b.primary_confidence,
                 u.email, u.name
          FROM upload_batches b
          LEFT JOIN users u ON b.user_id = u.id
          WHERE ${REAL_USER('b.user_id')}
          ORDER BY b.created_at DESC
          LIMIT ?`,
    args: [limit]
  });

  const scans = [];
  for (const batch of batches.rows) {
    const imgs = await client.execute({
      sql: 'SELECT id FROM upload_images WHERE batch_id = ? ORDER BY id ASC LIMIT 1',
      args: [batch.id]
    });
    const thumb = imgs.rows.length > 0
      ? `/api/uploads/${batch.id}/cover-image`
      : null;

    // Get country from the closest scan event
    const geo = await client.execute({
      sql: `SELECT country, city FROM analytics_events
            WHERE event = 'scan' AND user_id = ? AND created_at <= datetime(?, '+1 minute')
            ORDER BY created_at DESC LIMIT 1`,
      args: [batch.user_id ? Number(batch.user_id) : null, batch.created_at]
    });

    scans.push({
      id: batch.id,
      userName: batch.name || null,
      userEmail: batch.email || null,
      primaryMatch: batch.primary_match,
      primaryConfidence: batch.primary_confidence ? Number(batch.primary_confidence) : null,
      imageCount: Number(batch.image_count),
      thumbnail: thumb,
      country: geo.rows[0]?.country || null,
      city: geo.rows[0]?.city || null,
      createdAt: batch.created_at
    });
  }
  return scans;
}

async function deleteUserAccount(userId) {
  const uid = Number(userId);

  // Get user email for newsletter unsubscribe and audit log
  const userResult = await client.execute({
    sql: 'SELECT email FROM users WHERE id = ?',
    args: [uid]
  });
  const userEmail = userResult.rows[0]?.email || null;

  const tx = await client.transaction('write');
  try {
    // 1. Delete upload_images for this user's batches
    await tx.execute({
      sql: 'DELETE FROM upload_images WHERE batch_id IN (SELECT id FROM upload_batches WHERE user_id = ?)',
      args: [uid]
    });

    // 2. Delete identification_matches for this user's batches
    await tx.execute({
      sql: 'DELETE FROM identification_matches WHERE batch_id IN (SELECT id FROM upload_batches WHERE user_id = ?)',
      args: [uid]
    });

    // 3. Delete upload_batches
    await tx.execute({
      sql: 'DELETE FROM upload_batches WHERE user_id = ?',
      args: [uid]
    });

    // 4. Delete sessions
    await tx.execute({
      sql: 'DELETE FROM sessions WHERE user_id = ?',
      args: [uid]
    });

    // 5. Delete feedback
    await tx.execute({
      sql: 'DELETE FROM feedback WHERE user_id = ?',
      args: [uid]
    });

    // 6. Delete scan_log
    await tx.execute({
      sql: 'DELETE FROM scan_log WHERE user_id = ?',
      args: [uid]
    });

    // 7. Delete abuse_flags
    await tx.execute({
      sql: 'DELETE FROM abuse_flags WHERE user_id = ?',
      args: [uid]
    });

    // 8. Delete password_reset_tokens
    await tx.execute({
      sql: 'DELETE FROM password_reset_tokens WHERE user_id = ?',
      args: [uid]
    });

    // 9. Delete payments
    await tx.execute({
      sql: 'DELETE FROM payments WHERE user_id = ?',
      args: [uid]
    });

    // 10. Unsubscribe from newsletter
    if (userEmail) {
      await tx.execute({
        sql: 'UPDATE newsletter_subscribers SET unsubscribed_at = ? WHERE email = ?',
        args: [nowIso(), userEmail.toLowerCase().trim()]
      });
    }

    // 11. Anonymize audit_log (never delete — 3-year retention)
    await tx.execute({
      sql: "UPDATE audit_log SET user_email = '[deleted]', details = json_replace(COALESCE(details, '{}'), '$.email', '[deleted]') WHERE user_id = ?",
      args: [uid]
    });

    // 12. Nullify analytics_events user association
    await tx.execute({
      sql: 'UPDATE analytics_events SET user_id = NULL WHERE user_id = ?',
      args: [uid]
    });

    // 13. Write final audit log entry before deleting user
    await tx.execute({
      sql: "INSERT INTO audit_log (event_type, user_id, user_email, details, ip) VALUES (?, ?, ?, ?, ?)",
      args: ['account_deleted', uid, '[deleted]', JSON.stringify({ reason: 'user_requested' }), null]
    });

    // 14. Delete the user
    await tx.execute({
      sql: 'DELETE FROM users WHERE id = ?',
      args: [uid]
    });

    await tx.commit();
  } catch (err) {
    await tx.rollback();
    throw err;
  }
}


// Bot breakdown for the admin page (Varun, Dec 20 2026): who the automated visitors are and why they come.
const BOT_KINDS = [
  { kind: 'Search engines', why: 'Read your pages so they can appear in Google, Bing and other search results. Good for you: this is how people find the site.',
    pats: [/googlebot/i, /google-inspectiontool/i, /bingbot/i, /yandex/i, /duckduck/i, /baiduspider/i, /applebot/i, /petalbot/i, /slurp/i] },
  { kind: 'AI crawlers', why: 'AI companies (ChatGPT, Claude, Perplexity, TikTok and others) reading pages to train models or answer questions that quote your site.',
    pats: [/gptbot/i, /oai-searchbot/i, /chatgpt-user/i, /claudebot/i, /claude-web/i, /anthropic-ai/i, /perplexity/i, /ccbot/i, /bytespider/i, /amazonbot/i, /meta-externalagent/i, /meta-webindexer/i] },
  { kind: 'SEO tools', why: 'Marketing tools (Ahrefs, Semrush and similar) building link and ranking databases that site owners pay to search.',
    pats: [/ahrefsbot/i, /semrushbot/i, /dotbot/i, /mj12bot/i, /dataprovider/i, /serpstat/i, /seznam/i, /blexbot/i] },
  { kind: 'Link previews', why: 'A chat or social app fetching the page to draw a preview when someone shares an Orangutany link. Usually means a real person shared it.',
    pats: [/facebookexternalhit/i, /twitterbot/i, /linkedinbot/i, /whatsapp/i, /slackbot/i, /discordbot/i, /telegrambot/i, /skypeuripreview/i, /pinterest/i] },
  { kind: 'Automated browsers', why: 'Scripted browsers, including our own layout tests and uptime checks. Doof and Daffy test runs are marked internal and left out of your visitor counts.',
    pats: [/headlesschrome/i, /playwright/i, /puppeteer/i, /lighthouse/i, /uptime/i, /pingdom/i] },
  { kind: 'Scripts and scanners', why: 'Simple programs fetching pages directly, such as command-line tools, code libraries and automated security scanners.',
    pats: [/python-requests/i, /go-http-client/i, /curl\//i, /wget\//i, /axios\//i, /node-fetch/i, /java\//i, /okhttp/i, /libwww/i, /scrapy/i, /httpclient/i, /zgrab/i, /masscan/i] },
];
function botKind(ua) {
  if (!ua) return null;
  for (const k of BOT_KINDS) { const m = k.pats.find(p => p.test(ua)); if (m) return [k.kind, m.source.replace(/\\/g, '').replace(/\/$/, '')]; }
  if (/mediapartners-google|adsbot-google/i.test(ua)) return ['Search engines', 'google-ads-check'];
  if (BOT_PATTERNS.some(p => p.test(ua))) return ['Other bots', (ua.match(/[A-Za-z-]*(bot|crawl|spider)[A-Za-z-]*/i) || ['unnamed'])[0]];
  return null;
}
async function getBotBreakdown(days = 30) {
  const d = Math.min(Math.max(Number(days) || 30, 1), 365);
  const rows = (await client.execute({
    sql: `SELECT ip, user_agent FROM analytics_events WHERE created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ? || ' days')`,
    args: [String(-d)]
  })).rows;
  const agg = new Map(); let total = 0, botEvents = 0;
  for (const r of rows) {
    total++;
    const k = botKind(String(r.user_agent || ''));
    if (!k) continue;
    botEvents++;
    if (!agg.has(k[0])) agg.set(k[0], { kind: k[0], events: 0, sources: new Set(), names: new Map() });
    const a = agg.get(k[0]); a.events++; if (r.ip) a.sources.add(r.ip);
    a.names.set(k[1], (a.names.get(k[1]) || 0) + 1);
  }
  const why = Object.fromEntries(BOT_KINDS.map(k => [k.kind, k.why]));
  why['Other bots'] = 'Automated visitors that name themselves as bots but are not in the groups above.';
  const kinds = [...agg.values()].map(a => ({ kind: a.kind, why: why[a.kind], events: a.events, sources: a.sources.size,
    top: [...a.names.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4).map(([name, n]) => ({ name, n })) })).sort((x, y) => y.events - x.events);
  return { days: d, total, botEvents, kinds };
}

// Everything the top of the admin page shows, for the last 1 to 366 Toronto days.
// Periods of 2 to 92 days hold finished days only, through yesterday: a day that is still counting would look like a drop.
// One day means today so far. Longer periods are counted per month and end today; the page marks that month "so far".
async function getAudience(days = 30, now = new Date(), maxRows = 50000) {
  await refreshInternal();
  const span = Math.min(Math.max(Math.round(Number(days)) || 30, 1), 366);
  const today = torontoDay(now.toISOString());
  const end = span > 1 && span <= 92 ? addCalendarDays(today, -1) : today;
  const first = addCalendarDays(end, -(span - 1));
  const from = addCalendarDays(first, -span);
  // Newest first in small pages, up to a fixed limit. If the limit is reached the report says so.
  const rows = []; let last = null, more = true;
  while (more && rows.length < maxRows) {
    const size = Math.min(5000, maxRows - rows.length);
    const page = (await client.execute({
      sql: `SELECT id, event, user_id, metadata, ip, country, city, lat, lon, user_agent, created_at FROM analytics_events
            WHERE ${REAL_EVENT()} AND created_at >= ? ${last ? 'AND (created_at < ? OR (created_at = ? AND id < ?))' : ''} ORDER BY created_at DESC, id DESC LIMIT ${size}`,
      args: last ? [from, last.created_at, last.created_at, last.id] : [from]
    })).rows;
    rows.push(...page); last = page.at(-1); more = page.length === size;
  }
  const oldest = await client.execute('SELECT MIN(created_at) AS t FROM analytics_events');
  const readFrom = more && last ? torontoDay(last.created_at) : null; // the day where reading stopped, if it stopped early
  const list = [];
  for (let d = first; d <= end; d = addCalendarDays(d, 1)) list.push(d);
  const result = buildAudience(rows.filter(r => torontoDay(r.created_at) >= from), {
    days: list, today, byMonth: span > 92,
    tools: { botKind, isBrowser: ua => classifyUA(ua) === 'browser', findBursts, who: ip => ipParts(ip)?.who, dayOf: ms => torontoDay(new Date(ms).toISOString()) }
  });
  const firstRecorded = oldest.rows[0]?.t ? torontoDay(oldest.rows[0].t) : null;
  return { span, firstRecorded, comparable: !readFrom && firstRecorded !== null && firstRecorded < from, complete: !readFrom || readFrom < first, readFrom, ...result };
}

module.exports = {
  getAudience,
  getBotBreakdown,
  isInternalEmail,
  refreshInternal,
  dbReady,
  createUser,
  getPublicUser,
  findUserAuthByEmail,
  findUserAuthByGoogleSub,
  attachGoogleIdentity,
  updateUserName,
  createSession,
  getSessionWithUser,
  touchSession,
  deleteSession,
  deleteExpiredSessions,
  createUploadRecord,
  listUserUploads,
  getUserUploadDetail,
  trackEvent,
  updateEventGeo,
  getAnalyticsSummary,
  getRecentEvents,
  getScansByDay,
  getSignupsByDay,
  getTopSpecies,
  getGeoBreakdown,
  getVisitorBreakdown,
  getPageViewsByDay,
  torontoDay,
  findBursts,
  visitorKind,
  getEventFunnel,
  getFeatureUsage,
  featureName,
  listAllUsers,
  createPasswordResetToken,
  findValidResetToken,
  markResetTokenUsed,
  updateUserPassword,
  deleteUserSessions,
  deleteExpiredResetTokens,
  updateUploadStory,
  checkAnonQuota,
  checkAnonQuotaKeys,
  reserveAnonScan,
  releaseAnonScan,
  isAnonDailyCapReached,
  reserveUserScan,
  releaseUserScan,
  recordKindwiseUsage,
  getKindwiseUsage,
  ANON_DAILY_CAP,
  recordAnonScan,
  checkUserQuota,
  recordUserScan,
  cleanExpiredAnonQuotas,
  getCoverImageBlob,
  getImageBlob,
  insertFeedback,
  listFeedback,
  ANON_SCAN_LIMIT,
  FREE_SCAN_LIMIT,
  PRO_SCAN_DAILY_LIMIT,
  HOURLY_SCAN_LIMIT,
  setUserStripeCustomer,
  setUserSubscription,
  downgradeUser,
  findUserByStripeCustomerId,
  createPaymentRecord,
  getRevenueStats,
  logScan,
  checkAbusePatterns,
  createAbuseFlag,
  listAbuseFlags,
  getUnresolvedAbuseFlagCount,
  resolveAbuseFlag,
  markAbuseFlagNotified,
  suspendUser,
  unsuspendUser,
  isUserSuspended,
  getUserScanStats,
  writeAuditLog,
  getAuditLogs,
  addNewsletterSubscriber,
  unsubscribeNewsletter,
  listNewsletterSubscribers,
  getNewsletterStats,
  getAdminScanGallery,
  getUserUploadBatches,
  deleteUserAccount
};

async function getUserUploadBatches(userIds) {
  await dbReady;
  if (!userIds.length) return new Map();
  const map = new Map();
  for (const uid of userIds) {
    const result = await client.execute({
      sql: 'SELECT id, user_id, created_at FROM upload_batches WHERE user_id = ? ORDER BY created_at DESC',
      args: [uid]
    });
    if (result.rows.length > 0) {
      map.set(uid, result.rows.map(r => ({ id: r.id, createdAt: r.created_at })));
    }
  }
  return map;
}
