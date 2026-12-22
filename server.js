// Log unhandled errors but keep the server running — process.exit(1) was killing
// the server on any unhandled error, causing full outages on Render Starter plan.
process.on('uncaughtException', (err) => {
  // eslint-disable-next-line no-console
  console.error('[crash] uncaughtException (server stays up):', err);
});
process.on('unhandledRejection', (reason) => {
  // eslint-disable-next-line no-console
  console.error('[crash] unhandledRejection (server stays up):', reason);
});

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {
  SESSION_COOKIE_NAME,
  normalizeEmail,
  validateEmail,
  validatePassword,
  hashPassword,
  verifyPassword,
  createId,
  parseCookies,
  buildSessionCookie,
  buildClearSessionCookie
} = require('./src/auth');
const {
  createOAuthState,
  consumeOAuthState,
  buildGoogleAuthUrl,
  exchangeCodeForTokens,
  fetchGoogleProfile
} = require('./src/google-oauth');
const { verifyGoogleIdToken } = require('./src/google-id-token');
const {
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
  isInternalEmail,
  getScansByDay,
  getSignupsByDay,
  getTopSpecies,
  getGeoBreakdown,
  getVisitorBreakdown,
  getPageViewsByDay,
  getEventFunnel,
  getFeatureUsage,
  getBotBreakdown,
  updateUploadStory,
  getCoverImageBlob,
  getImageBlob,
  insertFeedback,
  listFeedback,
  listAllUsers,
  getUserScanStats,
  getUserUploadBatches,
  createPasswordResetToken,
  findValidResetToken,
  markResetTokenUsed,
  updateUserPassword,
  deleteUserSessions,
  deleteExpiredResetTokens,
  checkAnonQuota,
  checkUserQuota,
  cleanExpiredAnonQuotas,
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
  writeAuditLog,
  getAuditLogs,
  addNewsletterSubscriber,
  unsubscribeNewsletter,
  listNewsletterSubscribers,
  getNewsletterStats,
  getAdminScanGallery,
  checkAnonQuotaKeys,
  reserveAnonScan,
  releaseAnonScan,
  reserveUserScan,
  releaseUserScan,
  recordKindwiseUsage,
  getKindwiseUsage,
  ANON_DAILY_CAP,
  deleteUserAccount
} = require('./src/db');
const { sendWelcomeEmail, sendPasswordResetEmail, sendTestEmail, sendFeedbackNotification, sendUpgradeEmail, sendLifetimeUpgradeEmail, sendCancellationEmail, sendPaymentFailedEmail, sendAbuseAlertEmail, sendNewsletterWelcomeEmail } = require('./src/email');
const { runOnePost, listPosted } = require('./src/instagram');

// Guide species lookup for enriching scan results with look-alike images & guide links
const SPECIES_LOOKUP = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, 'species-lookup.json'), 'utf8'));
  } catch {
    return {};
  }
})();

// Mushroom stories — curated fun facts for scan results
const MUSHROOM_STORIES = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, 'mushroom-stories.json'), 'utf8'));
  } catch {
    return {};
  }
})();

// Where each species is most observed (top regions, peak months), from GBIF
// sightings 2015-2026. Loaded once at startup so scan results never wait on it.
const MARKET_POPULARITY = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, 'market-popularity.json'), 'utf8'));
  } catch {
    return {};
  }
})();

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const TOKEN_FILE = path.join(ROOT, 'design', 'tokens', 'tokens.json');

function loadDotEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;

    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim().replace(/^"|"$/g, '');
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadDotEnv();

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const API_URL = process.env.MUSHROOM_API_URL || 'https://mushroom.kindwise.com/api/v1/identification';
const API_LANGUAGE = process.env.MUSHROOM_API_LANGUAGE || 'en';
const ENABLE_MIX_CHECK = process.env.ENABLE_MIX_CHECK !== 'false';
const MIX_CONFIDENCE_THRESHOLD = Number(process.env.MIX_CONFIDENCE_THRESHOLD || 75);
const IDENTIFY_RATE_LIMIT_ENABLED = process.env.IDENTIFY_RATE_LIMIT_ENABLED !== 'false';
const RATE_LIMIT_WINDOW_MS = Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000);
const RATE_LIMIT_MAX = Number(process.env.RATE_LIMIT_MAX || 20);
const AUTH_RATE_LIMIT_ENABLED = process.env.AUTH_RATE_LIMIT_ENABLED !== 'false';
const AUTH_RATE_LIMIT_WINDOW_MS = Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS || 15 * 60_000);
const AUTH_RATE_LIMIT_MAX = Number(process.env.AUTH_RATE_LIMIT_MAX || 40);
const APP_BASE_URL = process.env.APP_BASE_URL || 'https://orangutany.com';
const TRUST_PROXY = process.env.TRUST_PROXY === 'true';
const SESSION_TTL_DAYS = Number(process.env.SESSION_TTL_DAYS || 30);
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const GOOGLE_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || `${APP_BASE_URL}/api/auth/google/callback`;
const MAX_IMAGE_BYTES = Number(process.env.MAX_IMAGE_BYTES || 8 * 1024 * 1024);
const MAX_IMAGE_BASE64_CHARS = Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 8;
const MAX_UPLOAD_IMAGES = 5;
// Covers 5 images at MAX_IMAGE_BYTES each plus base64 and JSON overhead before payload validation runs.
const IDENTIFY_BODY_MAX_BYTES = Math.ceil((MAX_IMAGE_BYTES * MAX_UPLOAD_IMAGES * 4) / 3) + 1024 * 1024;
const MIX_CHECK_TRIGGER_TOP_CONFIDENCE = 90;
const MIX_CHECK_TRIGGER_MARGIN = 15;

const ADMIN_EMAILS = new Set((process.env.ADMIN_EMAILS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean));

const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || '';
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || '';
const STRIPE_PRICE_ID = process.env.STRIPE_PRICE_ID || '';
const STRIPE_LIFETIME_PRICE_ID = process.env.STRIPE_LIFETIME_PRICE_ID || '';
let stripe = null;
if (STRIPE_SECRET_KEY) {
  const Stripe = require('stripe');
  stripe = new Stripe(STRIPE_SECRET_KEY);
}

async function lookupGeo(ip) {
  if (!ip || ip === 'unknown' || ip === '127.0.0.1' || ip === '::1') return null;
  try {
    const resp = await fetch(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,countryCode,country,city,lat,lon`);
    const data = await resp.json();
    if (data.status === 'success') return { country: data.countryCode || data.country, city: data.city, lat: data.lat || null, lon: data.lon || null };
  } catch { /* ignore */ }
  return null;
}

function trackAndGeo(event, userId, metadata, ip, userAgent) {
  trackEvent({ event, userId, metadata, ip, userAgent }).then(eventId => {
    lookupGeo(ip).then(geo => {
      if (geo) updateEventGeo(eventId, geo.country, geo.city, geo.lat, geo.lon).catch(() => {});
    }).catch(() => {});
  }).catch(() => {});
}

function isAdmin(user) {
  if (!user?.email) return false;
  return ADMIN_EMAILS.has(user.email.toLowerCase());
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'image/gif'
]);

const REQUESTED_DETAILS = [
  'common_names',
  'url',
  'description',
  'edibility',
  'psychoactive',
  'characteristic',
  'look_alike',
  'taxonomy',
  'rank',
  'gbif_id',
  'inaturalist_id',
  'image',
  'images'
];

// No longer used as a visible message — see buildFallbackTraits() instead
const TRAIT_FALLBACK_SENTINEL = '__no_api_traits__';
const SESSION_CLEANUP_INTERVAL_MS = 15 * 60 * 1000;

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const identifyRateLimitStore = new Map();
const anonIdentifyBurstStore = new Map();
const ANON_IDENTIFY_PER_MINUTE = Number(process.env.ANON_IDENTIFY_PER_MINUTE || 3);
let anonCapAlertDay = null;
function notifyAnonDailyCap() {
  const day = new Date().toISOString().slice(0, 10);
  if (anonCapAlertDay === day) return;
  anonCapAlertDay = day;
  console.warn(`[quota] Daily cap of ${ANON_DAILY_CAP} not-signed-up scans reached`);
  const adminEmail = [...ADMIN_EMAILS][0];
  if (adminEmail) {
    sendAbuseAlertEmail(adminEmail, {
      userId: null, userEmail: null, ip: null, reason: 'anon_daily_cap_hit',
      metadata: { cap: ANON_DAILY_CAP, day },
    }).catch(() => {});
  }
}
const authRateLimitStore = new Map();
const globalRateLimitStore = new Map();
const newsletterRateLimitStore = new Map();
const trackRateLimitStore = new Map();
// Events the browser may send to /api/track (server-side events like scan/signup/login are recorded directly).
const TRACK_EVENTS = new Set(['page_view', 'button_click', 'share_card', 'guide_view', 'guide_click']);
const loginFailStore = new Map(); // track failed login attempts per email

const GLOBAL_RATE_LIMIT_WINDOW_MS = 60_000;
const GLOBAL_RATE_LIMIT_MAX = 120; // 120 requests/min per IP
const LOGIN_LOCKOUT_ATTEMPTS = 5;
const LOGIN_LOCKOUT_WINDOW_MS = 15 * 60_000; // 15 min lockout after 5 failures

// Track DB init state for /api/ping diagnostic endpoint
let dbInitialized = false;
let dbInitError = null;

// Startup and periodic cleanup run after DB is initialized
dbReady.then(() => {
  dbInitialized = true;
  deleteExpiredSessions().catch(() => {});
  deleteExpiredResetTokens().catch(() => {});
  setInterval(() => {
    deleteExpiredSessions().catch(() => {});
    deleteExpiredResetTokens().catch(() => {});
    cleanExpiredAnonQuotas().catch(() => {});
  }, SESSION_CLEANUP_INTERVAL_MS).unref();
}).catch((err) => {
  dbInitError = err;
  // eslint-disable-next-line no-console
  console.error('[startup] DB initialization failed:', err);
  // Do not exit — keep server alive so /api/ping can report the error
});

function securityHeaders(req) {
  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'"
    ].join('; ')
  };

  const forwardedProto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
  if (forwardedProto === 'https') {
    headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains; preload';
  }

  return headers;
}

function sendJson(req, res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    ...securityHeaders(req),
    ...extraHeaders,
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8'
  });
  res.end(JSON.stringify(payload));
}

function serveFile(req, res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      sendJson(req, res, 404, { error: 'Not found' });
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = CONTENT_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { ...securityHeaders(req), 'Content-Type': contentType });
    res.end(data);
  });
}

const IP_LIKE = /^[0-9a-fA-F:.]{3,45}$/;

function getClientIp(req) {
  if (TRUST_PROXY) {
    // Cloudflare sets CF-Connecting-IP itself and rejects requests that try to
    // supply it (error 1000), so it cannot be forged. X-Forwarded-For can be:
    // its first entry is whatever the visitor sent. Prefer Cloudflare's header.
    const cfIp = String(req.headers['cf-connecting-ip'] || '').trim();
    if (cfIp && IP_LIKE.test(cfIp)) return cfIp;
    const forwardedFor = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (forwardedFor) return forwardedFor;
  }
  if (req.socket?.remoteAddress) return req.socket.remoteAddress;
  return 'unknown';
}

// Random, anonymous per-browser id: lets the free-scan limit follow a phone
// across networks. It is never linked to a person; it only ADDS a limit.
const DEVICE_COOKIE = 'oz_did';
const DEVICE_ID_RE = /^[a-f0-9]{32}$/;

function getDeviceIds(req) {
  const ids = new Set();
  const fromCookie = String(parseCookies(req)[DEVICE_COOKIE] || '').toLowerCase();
  if (DEVICE_ID_RE.test(fromCookie)) ids.add(fromCookie);
  const fromHeader = String(req.headers['x-device-id'] || '').toLowerCase();
  if (DEVICE_ID_RE.test(fromHeader)) ids.add(fromHeader);
  return [...ids];
}

function deviceCookieHeader(req, deviceIds) {
  const fromCookie = String(parseCookies(req)[DEVICE_COOKIE] || '').toLowerCase();
  if (DEVICE_ID_RE.test(fromCookie)) return {};
  const id = deviceIds[0] || require('node:crypto').randomBytes(16).toString('hex');
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const secure = proto === 'https' || process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return { 'Set-Cookie': `${DEVICE_COOKIE}=${id}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${secure}` };
}

function anonQuotaKeys(clientIp, deviceIds) {
  return [clientIp, ...deviceIds.map((id) => `d:${id}`)];
}

function checkRateLimit(store, key, windowMs, maxRequests) {
  const now = Date.now();
  const current = store.get(key);
  let entry = current;

  if (!entry || now >= entry.resetAt) {
    entry = { count: 0, resetAt: now + windowMs };
  }

  entry.count += 1;
  store.set(key, entry);

  if (store.size > 5000) {
    for (const [mapKey, value] of store.entries()) {
      if (now >= value.resetAt) store.delete(mapKey);
    }
  }

  if (entry.count > maxRequests) {
    return { limited: true, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }

  return { limited: false, retryAfterSec: 0 };
}

function getRequestOrigin(req) {
  const forwardedProto = TRUST_PROXY ? String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() : '';
  const proto = forwardedProto || (req.socket?.encrypted ? 'https' : 'http');
  const forwardedHost = TRUST_PROXY ? String(req.headers['x-forwarded-host'] || '').split(',')[0].trim() : '';
  const host = forwardedHost || String(req.headers.host || '').trim();
  if (!host) return null;
  return `${proto}://${host}`;
}

function getAllowedOrigins(req) {
  const allowed = new Set();
  const requestOrigin = getRequestOrigin(req);
  if (requestOrigin) allowed.add(requestOrigin);

  try {
    allowed.add(new URL(APP_BASE_URL).origin);
  } catch {
    // Ignore malformed APP_BASE_URL.
  }

  return allowed;
}

function isSameOriginOrNoOrigin(req) {
  const originHeader = String(req.headers.origin || '').trim();
  if (!originHeader) return true;

  let origin;
  try {
    origin = new URL(originHeader).origin;
  } catch {
    return false;
  }

  return getAllowedOrigins(req).has(origin);
}

function requireSameOrigin(req, res) {
  if (isSameOriginOrNoOrigin(req)) return true;
  jsonError(req, res, 403, 'Blocked by origin policy.');
  return false;
}

function recordLoginFailure(key) {
  const now = Date.now();
  const entry = loginFailStore.get(key);
  if (!entry || now >= entry.resetAt) {
    loginFailStore.set(key, { count: 1, resetAt: now + LOGIN_LOCKOUT_WINDOW_MS });
  } else {
    entry.count += 1;
  }
  // Cleanup old entries
  if (loginFailStore.size > 5000) {
    for (const [k, v] of loginFailStore.entries()) {
      if (now >= v.resetAt) loginFailStore.delete(k);
    }
  }
}

function enforceRouteRateLimit(req, res, store, windowMs, maxRequests, message) {
  const ip = getClientIp(req);
  const outcome = checkRateLimit(store, ip, windowMs, maxRequests);
  if (!outcome.limited) return true;

  sendJson(req, res, 429, { error: message }, { 'Retry-After': String(outcome.retryAfterSec) });
  return false;
}

function parseBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let received = 0;
    const chunks = [];

    req.on('data', (chunk) => {
      received += chunk.length;
      if (received > maxBytes) {
        reject(new Error('Request too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON payload.'));
      }
    });

    req.on('error', () => reject(new Error('Failed to read request body.')));
  });
}

function jsonError(req, res, status, message) {
  sendJson(req, res, status, { error: message });
}

function getSessionTtlSeconds() {
  const days = Number.isFinite(SESSION_TTL_DAYS) ? SESSION_TTL_DAYS : 30;
  return Math.max(1, Math.floor(days * 24 * 60 * 60));
}

function computeSessionExpiryIso() {
  const ms = getSessionTtlSeconds() * 1000;
  return new Date(Date.now() + ms).toISOString();
}

function toPublicUser(userRow) {
  if (!userRow) return null;
  return {
    id: userRow.id,
    email: userRow.email,
    name: userRow.name || '',
    emailVerified: Boolean(userRow.email_verified ?? userRow.emailVerified),
    tier: userRow.tier || 'free',
    membershipStartedAt: userRow.membership_started_at || null,
    membershipExpiresAt: userRow.membership_expires_at || null,
    // Internal only — used by checkout/cancel handlers, never sent to client
    stripe_customer_id: userRow.stripe_customer_id || null,
    stripe_subscription_id: userRow.stripe_subscription_id || null,
    hasStripeCustomer: !!(userRow.stripe_customer_id),
    createdAt: userRow.created_at || userRow.createdAt,
    updatedAt: userRow.updated_at || userRow.updatedAt
  };
}

async function getAuthContext(req) {
  const cookies = parseCookies(req);
  const sessionId = cookies[SESSION_COOKIE_NAME];
  if (!sessionId) return null;

  const session = await getSessionWithUser(sessionId);
  if (!session) return null;

  const expiresAt = new Date(session.expires_at).getTime();
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) {
    await deleteSession(sessionId);
    return null;
  }

  await touchSession(sessionId);
  return {
    sessionId,
    user: toPublicUser(session)
  };
}

function setSession(res, req, sessionId) {
  res.setHeader('Set-Cookie', buildSessionCookie(req, sessionId, getSessionTtlSeconds()));
}

function clearSession(res, req) {
  res.setHeader('Set-Cookie', buildClearSessionCookie(req));
}

function redirect(req, res, location) {
  res.writeHead(302, {
    ...securityHeaders(req),
    Location: location
  });
  res.end();
}

function firstText(value) {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item === 'string' && item.trim()) return item.trim();
      if (item && typeof item.name === 'string' && item.name.trim()) return item.name.trim();
    }
  }
  if (value && typeof value === 'object' && typeof value.name === 'string' && value.name.trim()) {
    return value.name.trim();
  }
  return '';
}

function toPercent(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  if (n <= 1) return Math.round(n * 100);
  return Math.round(Math.min(100, Math.max(0, n)));
}

function inferEdible(details = {}) {
  const edible = details.edibility ?? details.edible ?? details.is_edible;
  if (typeof edible === 'string') {
    const normalized = edible.trim().toLowerCase();
    const labels = {
      choice: 'Edible (choice)',
      edible: 'Edible',
      'edible when cooked': 'Edible when cooked',
      caution: 'Caution',
      medicinal: 'Medicinal',
      inedible: 'Inedible',
      poisonous: 'Poisonous',
      deadly: 'Deadly poisonous'
    };
    return labels[normalized] || edible;
  }
  if (typeof edible === 'boolean') return edible ? 'Edible' : 'Not edible';

  const text = [details.edibility, details.edibility_description, details.toxicity, details.warning]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (text.includes('poison') || text.includes('toxic') || text.includes('not edible')) return 'Not edible';
  if (text.includes('edible')) return 'Edible';
  return 'Unknown';
}

function inferPsychedelic(details = {}) {
  const value = details.psychoactive ?? details.psychedelic ?? details.is_psychoactive;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';

  const text = [details.description, details.wiki_description, details.effects]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (text.includes('psilocybin') || text.includes('psychoactive') || text.includes('hallucin')) return 'Yes';
  return 'Unknown';
}

function extractTraits(details = {}) {
  if (details.characteristic && typeof details.characteristic === 'object' && !Array.isArray(details.characteristic)) {
    const structured = [];
    for (const [key, val] of Object.entries(details.characteristic)) {
      if (typeof val === 'string' && val.trim()) structured.push(`${key}: ${val.trim()}`);
    }
    if (structured.length) return structured.slice(0, 6);
  }

  const candidates = [
    details.characteristics,
    details.characteristic,
    details.identification,
    details.key_features,
    details.look,
    details.cap,
    details.gills,
    details.stem
  ];

  const values = [];
  for (const candidate of candidates) {
    if (!candidate) continue;

    if (Array.isArray(candidate)) {
      for (const item of candidate) {
        if (typeof item === 'string' && item.trim()) values.push(item.trim());
      }
      continue;
    }

    if (typeof candidate === 'string' && candidate.trim()) {
      values.push(candidate.trim());
      continue;
    }

    if (typeof candidate === 'object') {
      for (const v of Object.values(candidate)) {
        if (typeof v === 'string' && v.trim()) values.push(v.trim());
      }
    }
  }

  return Array.from(new Set(values)).slice(0, 4);
}

function normalizeRole(role) {
  const value = String(role || '').trim().toLowerCase();
  const supported = new Set(['top', 'gills', 'stalk', 'environment', 'extra']);
  return supported.has(value) ? value : 'extra';
}

function roleLabel(role) {
  const labels = {
    top: 'Top of cap',
    gills: 'Bottom / gills',
    stalk: 'Stalk',
    environment: 'Environment',
    extra: 'Extra detail'
  };
  return labels[role] || 'Extra detail';
}

function buildUploadGuidance(photoRoles, imageCount = 0) {
  const fallbackRoles = ['top', 'gills', 'stalk', 'environment', 'extra'].slice(0, Math.max(0, imageCount));
  const normalized = Array.isArray(photoRoles) && photoRoles.length ? photoRoles.map(normalizeRole) : fallbackRoles;
  const unique = Array.from(new Set(normalized));
  const recommended = ['top', 'gills', 'stalk', 'environment'];
  const missing = recommended.filter((role) => !unique.includes(role));

  return {
    uploadedRoles: unique.map(roleLabel),
    missingRecommendedRoles: missing.map(roleLabel)
  };
}

function buildFallbackTraits({ edibility, taxonomy, description, scientificName }) {
  const traits = [];
  if (edibility) {
    const labels = { edible: 'Edible species', poisonous: 'Poisonous — do not consume', toxic: 'Toxic — do not consume', inedible: 'Not considered edible', psychoactive: 'Psychoactive species' };
    traits.push(labels[edibility] || `Edibility: ${edibility}`);
  }
  if (taxonomy?.family) traits.push(`Family: ${taxonomy.family}`);
  if (taxonomy?.order) traits.push(`Order: ${taxonomy.order}`);
  if (description && typeof description === 'string') {
    const sentence = description.split(/[.!]/)[0];
    if (sentence && sentence.length > 20 && sentence.length < 120) traits.push(sentence.trim());
  }
  if (!traits.length) traits.push(`Matched to ${scientificName}`);
  return traits.slice(0, 4);
}

function buildWhyMatch({ score, traits, description, edibility, psychoactive, uploadGuidance }) {
  const reasons = [];

  if (score >= 80) reasons.push(`High confidence prediction (${score}%).`);
  else if (score >= 55) reasons.push(`Moderate confidence prediction (${score}%).`);
  else reasons.push(`Low confidence prediction (${score}%). Treat as a hint only.`);

  if (traits.length) {
    reasons.push(`Key visual traits align: ${traits.slice(0, 2).join('; ')}.`);
  } else if (description) {
    reasons.push('The species profile details align with what was visible in your photos.');
  }

  if (uploadGuidance.missingRecommendedRoles.length === 0) {
    reasons.push('You provided all core angles (top, gills, stalk, environment), which improves quality.');
  } else {
    reasons.push(`Adding photos of the ${uploadGuidance.missingRecommendedRoles.join(', ').replace(/, ([^,]*)$/, ' and $1')} could improve this identification.`);
  }

  if (String(edibility).toLowerCase().includes('poison') || String(edibility).toLowerCase().includes('deadly')) {
    reasons.push('Safety signal indicates possible toxicity.');
  }
  if (String(psychoactive).toLowerCase().includes('yes')) {
    reasons.push('This species is known to contain psychoactive compounds.');
  }

  return reasons.slice(0, 4);
}

// GBIF keeps old names as synonyms. The identification API sometimes returns a
// synonym's GBIF key, and a map drawn from that key shows only the records still
// filed under the old name (e.g. Psathyrella candolleana: 16k of 38k sightings).
// Resolve each key to its accepted taxon once and cache the answer.
const gbifAcceptedCache = new Map();
async function resolveAcceptedGbifKey(key) {
  if (!Number.isInteger(key) || key <= 0) return key;
  if (gbifAcceptedCache.has(key)) return gbifAcceptedCache.get(key);
  let accepted = key;
  try {
    const res = await fetch(`https://api.gbif.org/v1/species/${key}`, { signal: AbortSignal.timeout(2500) });
    if (res.ok) {
      const data = await res.json();
      if (Number.isInteger(data.acceptedKey) && data.acceptedKey > 0) accepted = data.acceptedKey;
      gbifAcceptedCache.set(key, accepted);
    }
  } catch {
    // Network trouble: keep the original key and try again next scan.
  }
  return accepted;
}

// Never hold a scan result for more than this waiting on GBIF. A slow lookup
// keeps running in the background and fills the cache for the next scan.
const GBIF_ACCEPTED_WAIT_MS = 600;

async function resolveAcceptedGbifIds(matches) {
  await Promise.all(matches.map(async (match) => {
    const key = Number(match.gbifId);
    if (!Number.isInteger(key) || key <= 0) return;
    if (gbifAcceptedCache.has(key)) { match.gbifId = gbifAcceptedCache.get(key); return; }
    const timeout = new Promise((resolve) => setTimeout(() => resolve(key), GBIF_ACCEPTED_WAIT_MS));
    match.gbifId = await Promise.race([resolveAcceptedGbifKey(key), timeout]);
  }));
  return matches;
}

// The provider's suggestion list, from whichever place the reply puts it. Returns the value found
// there (which callers must check is an array), or undefined if the reply has none of the places.
function extractSuggestions(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return undefined;
  const result = payload.result && typeof payload.result === 'object' ? payload.result : null;
  if (result?.classification && typeof result.classification === 'object' && 'suggestions' in result.classification) {
    return result.classification.suggestions;
  }
  if (result && 'suggestions' in result) return result.suggestions;
  if ('suggestions' in payload) return payload.suggestions;
  return undefined;
}

// A suggestion we can safely turn into a match: an object with a usable name, and a numeric score
// if it carries one.
function isUsableSuggestion(suggestion) {
  if (!suggestion || typeof suggestion !== 'object' || Array.isArray(suggestion)) return false;
  const details = suggestion.details || suggestion.result;
  if (details !== undefined && details !== null && (typeof details !== 'object' || Array.isArray(details))) return false;
  const hasName = (typeof suggestion.name === 'string' && suggestion.name.trim() !== '') ||
    Boolean(firstText(details?.scientific_name)) || Boolean(firstText(details?.common_names)) ||
    Boolean(firstText(suggestion.common_names));
  if (!hasName) return false;
  for (const key of ['probability', 'confidence', 'score']) {
    if (suggestion[key] !== undefined && !(typeof suggestion[key] === 'number' && Number.isFinite(suggestion[key]))) return false;
  }
  return true;
}

function normalizeMatches(payload, uploadGuidance) {
  const found = extractSuggestions(payload);
  const suggestions = Array.isArray(found) ? found : [];

  return suggestions.slice(0, 3).map((suggestion) => {
    const details = suggestion.details || suggestion.result || {};
    const commonName =
      firstText(details.common_names) ||
      firstText(details.common_name) ||
      firstText(suggestion.common_names) ||
      suggestion.name ||
      'Unknown species';

    const scientificName = suggestion.name || firstText(details.scientific_name) || commonName;
    const traits = extractTraits(details);
    const taxonomy = details.taxonomy && typeof details.taxonomy === 'object' ? details.taxonomy : null;
    // Enrich look-alikes with guide data (images, distinction, guide links)
    const rawLookAlikes = Array.isArray(details.look_alike)
      ? details.look_alike
          .map((item) => (item && typeof item.name === 'string' ? item.name.trim() : ''))
          .filter(Boolean)
          .slice(0, 5)
      : [];
    const guideEntry = SPECIES_LOOKUP[scientificName.toLowerCase()];
    const guideLookAlikes = guideEntry?.lookAlikes || [];
    const lookAlikes = rawLookAlikes.length > 0 || guideLookAlikes.length > 0
      ? (guideLookAlikes.length > 0 ? guideLookAlikes : rawLookAlikes).slice(0, 5)
      : [];
    const wikiUrl = firstText(details.url);
    const description = firstText(details.description) || firstText(details.wiki_description);
    const representativeImage = firstText(details.image);
    const edibility = inferEdible(details);
    const psychoactive = inferPsychedelic(details);
    const score = toPercent(suggestion.probability ?? suggestion.confidence ?? suggestion.score ?? 0);

    const caution =
      firstText(details.warning) ||
      firstText(details.toxicity) ||
      (edibility.toLowerCase().includes('deadly') || edibility.toLowerCase().includes('poison')
        ? 'Potentially dangerous if consumed.'
        : '') ||
      'Do not consume without local expert verification.';

    return {
      commonName,
      scientificName,
      edible: edibility,
      psychedelic: psychoactive,
      score,
      traits: traits.length ? traits : buildFallbackTraits({ edibility, taxonomy, description, scientificName }),
      caution,
      taxonomy,
      description,
      wikiUrl,
      lookAlikes,
      guideUrl: guideEntry ? `https://guide.orangutany.com/mushrooms/${guideEntry.slug}` : null,
      guideHeroImage: guideEntry?.heroImage || null,
      story: MUSHROOM_STORIES[scientificName.toLowerCase()]?.story || null,
      regional: MARKET_POPULARITY[scientificName.toLowerCase()] || null,
      representativeImage,
      rank: firstText(details.rank),
      gbifId: details.gbif_id ?? null,
      inaturalistId: details.inaturalist_id ?? null,
      whyMatch: buildWhyMatch({
        score,
        traits: traits.length ? traits : buildFallbackTraits({ edibility, taxonomy, description, scientificName }),
        description,
        edibility,
        psychoactive,
        uploadGuidance
      })
    };
  });
}

function buildIdentifyUrl(includeDetails = true) {
  const targetUrl = new URL(API_URL);
  if (includeDetails) targetUrl.searchParams.set('details', REQUESTED_DETAILS.join(','));
  targetUrl.searchParams.set('language', API_LANGUAGE);
  return targetUrl.toString();
}

// Closed set of reasons we log for a failed identification. Never log provider text or error.message:
// either can echo request data.
const IDENTIFY_REASONS = new Set(['unreachable', 'bad_status', 'unreadable', 'bad_json', 'empty', 'bad_shape']);
// Reasons where the provider did answer (HTTP 200) but the reply was unusable. Such a call may still be
// billed, so it is logged as an unconfirmed call. A failed main identification gives the user's scan
// back; a failed optional photo consistency check does not (the scan itself succeeded).
const PROVIDER_ANSWERED_REASONS = new Set(['unreadable', 'bad_json', 'empty', 'bad_shape']);
class IdentifyError extends Error {
  constructor(reason, status) {
    super('identification failed');
    this.reason = IDENTIFY_REASONS.has(reason) ? reason : 'unexpected';
    this.status = Number.isInteger(status) ? status : undefined;
  }
}
function identifyLogReason(error) {
  if (!(error instanceof IdentifyError)) return 'reason=unexpected';
  return `reason=${error.reason}${error.status !== undefined ? ` status=${error.status}` : ''}`;
}

async function requestIdentification(images, includeDetails = true) {
  let upstreamResponse;
  try {
    upstreamResponse = await fetch(buildIdentifyUrl(includeDetails), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Api-Key': process.env.MUSHROOM_API_KEY
      },
      body: JSON.stringify({ images, similar_images: true })
    });
  } catch {
    throw new IdentifyError('unreachable');
  }

  // Nothing the provider sends back is logged or shown: only our own reason code and the HTTP status.
  if (!upstreamResponse.ok) {
    throw new IdentifyError('bad_status', upstreamResponse.status);
  }

  let rawText;
  try {
    rawText = await upstreamResponse.text();
  } catch {
    throw new IdentifyError('unreadable', upstreamResponse.status);
  }
  if (!rawText || !rawText.trim()) {
    throw new IdentifyError('empty', upstreamResponse.status);
  }
  let payload;
  try {
    payload = JSON.parse(rawText);
  } catch {
    throw new IdentifyError('bad_json', upstreamResponse.status);
  }
  // Success needs an explicit list of suggestions (an empty list is a genuine no-match) where every
  // entry can be turned into a match. Anything else (null, an error object, the wrong shape) is a
  // provider failure, not a no-match.
  const suggestions = extractSuggestions(payload);
  if (!Array.isArray(suggestions) || !suggestions.every(isUsableSuggestion)) {
    throw new IdentifyError('bad_shape', upstreamResponse.status);
  }
  return payload;
}

function extractTopPrediction(payload) {
  const found = extractSuggestions(payload);
  const suggestions = Array.isArray(found) ? found : [];

  const top = suggestions[0];
  if (!top) return null;

  const details = top.details || top.result || {};
  const commonName =
    firstText(details.common_names) ||
    firstText(details.common_name) ||
    firstText(top.common_names) ||
    top.name ||
    'Unknown species';

  const scientificName = top.name || firstText(details.scientific_name) || commonName;
  const confidence = toPercent(top.probability ?? top.confidence ?? top.score ?? 0);
  return { commonName, scientificName, confidence };
}

async function runConsistencyCheck(images, onCall = null) {
  if (!ENABLE_MIX_CHECK || images.length < 2) return null;

  // Every photo's call is waited for (so none is left uncounted), and every call the provider
  // answered is counted: a usable reply as a call, an unusable 200 reply as an unconfirmed call.
  const settled = await Promise.allSettled(
    images.map(async (image, index) => {
      let payload;
      try {
        payload = await requestIdentification([image], false);
      } catch (error) {
        if (onCall && error instanceof IdentifyError && PROVIDER_ANSWERED_REASONS.has(error.reason)) onCall('unconfirmed');
        throw error;
      }
      if (onCall) onCall('confirmed');
      const top = extractTopPrediction(payload);
      return {
        photoNumber: index + 1,
        topMatch: top?.scientificName || 'Unknown',
        commonName: top?.commonName || 'Unknown',
        confidence: top?.confidence ?? 0
      };
    })
  );
  if (settled.some((item) => item.status === 'rejected')) return null;
  const perPhoto = settled.map((item) => item.value);

  const strong = perPhoto.filter((item) => item.confidence >= MIX_CONFIDENCE_THRESHOLD && item.topMatch !== 'Unknown');
  const uniqueStrong = Array.from(new Set(strong.map((item) => item.topMatch)));

  if (uniqueStrong.length > 1) {
    const first = strong[0];
    const conflicting = strong.find((item) => item.topMatch !== first.topMatch) || strong[1];
    return {
      likelyMixed: true,
      message:
        `Possible mixed species upload: photo ${first.photoNumber} is closer to ${first.topMatch} (${first.confidence}%), ` +
        `while photo ${conflicting.photoNumber} is closer to ${conflicting.topMatch} (${conflicting.confidence}%).`,
      perPhoto
    };
  }

  return {
    likelyMixed: false,
    message: 'All uploaded photos appear consistent with a single species profile.',
    perPhoto
  };
}

function shouldRunConsistencyCheck(images, matches) {
  if (!ENABLE_MIX_CHECK || images.length < 2) return false;
  if (!Array.isArray(matches) || matches.length < 2) return true;

  const topScore = Number(matches[0]?.score || 0);
  const secondScore = Number(matches[1]?.score || 0);
  if (!Number.isFinite(topScore) || !Number.isFinite(secondScore)) return true;

  const margin = topScore - secondScore;
  return topScore < MIX_CHECK_TRIGGER_TOP_CONFIDENCE || margin < MIX_CHECK_TRIGGER_MARGIN;
}

function sanitizeReturnPath(value, fallback = '/') {
  const text = String(value || '').trim();
  if (!text) return fallback;
  if (text.length > 200) return fallback;
  if (/[\r\n]/.test(text)) return fallback;
  if (!text.startsWith('/')) return fallback;
  if (text.startsWith('//')) return fallback;
  return text;
}

function decodedBase64Size(base64) {
  const normalized = String(base64 || '').replace(/\s+/g, '');
  const length = normalized.length;
  const padding = normalized.endsWith('==') ? 2 : normalized.endsWith('=') ? 1 : 0;
  return Math.floor((length * 3) / 4) - padding;
}

function validateImagePayload(images, imageMeta) {
  for (let i = 0; i < images.length; i += 1) {
    const base64 = String(images[i] || '').replace(/\s+/g, '');
    if (!base64) {
      return `Image ${i + 1} is empty.`;
    }
    if (base64.length > MAX_IMAGE_BASE64_CHARS) {
      return `Image ${i + 1} exceeds ${Math.floor(MAX_IMAGE_BYTES / (1024 * 1024))}MB.`;
    }
    if (!/^[A-Za-z0-9+/=]+$/.test(base64)) {
      return `Image ${i + 1} uses an unsupported encoding format.`;
    }

    const sizeBytes = decodedBase64Size(base64);
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > MAX_IMAGE_BYTES) {
      return `Image ${i + 1} exceeds ${Math.floor(MAX_IMAGE_BYTES / (1024 * 1024))}MB.`;
    }

    const meta = Array.isArray(imageMeta) ? imageMeta[i] || {} : {};
    const mimeType = String(meta.mimeType || '').trim().toLowerCase();
    if (mimeType && !ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
      return `Image ${i + 1} has unsupported file type (${mimeType}).`;
    }
  }

  return '';
}

function isGoogleAuthConfigured() {
  return Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET && GOOGLE_REDIRECT_URI);
}

async function handleAuthRegister(req, res) {
  let body;
  try {
    body = await parseBody(req, 2 * 1024 * 1024);
  } catch (error) {
    jsonError(req, res, 400, error.message);
    return;
  }

  // Honeypot: bots fill hidden fields — reject silently
  if (body.website || body.url || body.phone_confirm) {
    sendJson(req, res, 200, { user: { id: 0, email: '', name: '' } }); // fake success
    return;
  }

  const email = normalizeEmail(body.email);
  const password = String(body.password || '');
  const name = String(body.name || '').trim();

  const emailCheck = validateEmail(email);
  if (!emailCheck.valid) {
    jsonError(req, res, 400, emailCheck.message);
    return;
  }

  const passwordCheck = validatePassword(password);
  if (!passwordCheck.valid) {
    jsonError(req, res, 400, passwordCheck.message);
    return;
  }

  const existingUser = await findUserAuthByEmail(email);
  if (existingUser) {
    const msg = existingUser.google_sub
      ? 'An account with this email already exists. Try signing in with Google.'
      : 'An account with this email already exists. Try logging in instead.';
    jsonError(req, res, 409, msg);
    return;
  }

  const hashed = hashPassword(password);
  const user = await createUser({
    email,
    name,
    passwordHash: hashed.hash,
    passwordSalt: hashed.salt,
    googleSub: null,
    emailVerified: false
  });

  const sessionId = createId();
  await createSession({
    sessionId,
    userId: user.id,
    expiresAt: computeSessionExpiryIso(),
    ip: getClientIp(req),
    userAgent: String(req.headers['user-agent'] || '')
  });
  setSession(res, req, sessionId);

  trackAndGeo('signup', user.id, { email }, getClientIp(req), req.headers['user-agent'] || null);
  writeAuditLog({ eventType: 'signup', userId: user.id, userEmail: email, details: { method: 'email' }, ip: getClientIp(req) }).catch(() => {});
  sendWelcomeEmail(email, name).catch(() => {});
  const { stripe_customer_id: _sc2, stripe_subscription_id: _ss2, ...safeRegUser } = user;
  sendJson(req, res, 201, { user: safeRegUser });
}

async function handleAuthLogin(req, res) {
  let body;
  try {
    body = await parseBody(req, 2 * 1024 * 1024);
  } catch (error) {
    jsonError(req, res, 400, error.message);
    return;
  }

  const email = normalizeEmail(body.email);
  const password = String(body.password || '');

  // Brute-force lockout: 5 failed attempts in 15 min = locked
  const lockKey = email || getClientIp(req);
  const lockEntry = loginFailStore.get(lockKey);
  if (lockEntry && lockEntry.count >= LOGIN_LOCKOUT_ATTEMPTS && Date.now() < lockEntry.resetAt) {
    const retryAfter = Math.ceil((lockEntry.resetAt - Date.now()) / 1000);
    sendJson(req, res, 429, { error: 'Too many failed login attempts. Please try again later.' }, { 'Retry-After': String(retryAfter) });
    return;
  }

  const userRow = await findUserAuthByEmail(email);
  if (!userRow || !userRow.password_hash || !userRow.password_salt) {
    recordLoginFailure(lockKey);
    jsonError(req, res, 401, 'Invalid email or password.');
    return;
  }

  const ok = verifyPassword(password, userRow.password_salt, userRow.password_hash);
  if (!ok) {
    recordLoginFailure(lockKey);
    jsonError(req, res, 401, 'Invalid email or password.');
    return;
  }

  // Clear failures on success
  loginFailStore.delete(lockKey);

  const sessionId = createId();
  await createSession({
    sessionId,
    userId: userRow.id,
    expiresAt: computeSessionExpiryIso(),
    ip: getClientIp(req),
    userAgent: String(req.headers['user-agent'] || '')
  });
  setSession(res, req, sessionId);

  trackAndGeo('login', userRow.id, { email }, getClientIp(req), req.headers['user-agent'] || null);
  writeAuditLog({ eventType: 'login', userId: userRow.id, userEmail: email, details: { method: 'email' }, ip: getClientIp(req) }).catch(() => {});
  const loginUser = await getPublicUser(userRow.id);
  const { stripe_customer_id: _sc, stripe_subscription_id: _ss, ...safeLoginUser } = loginUser;
  sendJson(req, res, 200, { user: safeLoginUser });
}

async function handleAuthLogout(req, res) {
  const cookies = parseCookies(req);
  const sessionId = cookies[SESSION_COOKIE_NAME];
  if (sessionId) {
    await deleteSession(sessionId);
  }
  clearSession(res, req);
  sendJson(req, res, 200, { ok: true });
}

// Users' scan photos are private: only the signed-in owner (or an admin) may load them.
// Returns false for anonymous visitors, other accounts, expired sessions and ownerless batches,
// and the caller answers 404 so image ids cannot be probed (Doof review #99).
async function canViewUserImage(req, row) {
  if (!row) return false;
  const auth = await getAuthContext(req);
  if (!auth?.user) return false;
  if (isAdmin(auth.user)) return true;
  return row.owner_id != null && Number(row.owner_id) === Number(auth.user.id);
}

async function handleDeleteAccount(req, res) {
  const auth = await getAuthContext(req);
  if (!auth) { jsonError(req, res, 401, 'Not authenticated'); return; }

  let body;
  try {
    body = await parseBody(req, 1024);
  } catch (error) {
    jsonError(req, res, 400, error.message);
    return;
  }

  if (body.confirm !== true) {
    jsonError(req, res, 400, 'Must confirm account deletion');
    return;
  }

  const user = auth.user;

  // Billing must be provably stopped before the account is deleted; otherwise the customer could
  // keep being billed with no account to manage it (Doof review #79/#80/#82). Billing is checked
  // per Stripe customer (not only the stored subscription id, which can be stale or invalid):
  // every live subscription of that customer is cancelled first. Any doubt => nothing is deleted.
  const fullUser = await getPublicUser(user.id);
  const customerId = fullUser?.stripe_customer_id || null;
  const supportMsg = 'We could not confirm your subscription is cancelled, so your account was not deleted. Please try again, or email support@orangutany.com and we will do it for you.';
  if (fullUser?.tier === 'pro' && !customerId) {
    // Monthly Pro with no billing reference: we cannot prove billing has stopped.
    jsonError(req, res, 409, supportMsg);
    return;
  }
  if (customerId) {
    if (!stripe) { jsonError(req, res, 503, supportMsg); return; }
    try {
      const LIVE = new Set(['active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused']);
      const subs = await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 100 });
      // An incomplete list can hide a live subscription: never delete on partial information (Doof #86).
      if (subs.has_more) throw new Error('subscription list incomplete');
      for (const sub of subs.data || []) {
        if (LIVE.has(sub.status)) await stripe.subscriptions.cancel(sub.id);
      }
      const after = await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 100 });
      if (after.has_more || (after.data || []).some((sub) => LIVE.has(sub.status))) throw new Error('subscription still live or list incomplete after cancel');
      // eslint-disable-next-line no-console
      console.log(`[account-delete] No live subscriptions remain for user ${user.id}`);
    } catch (stripeErr) {
      // eslint-disable-next-line no-console
      console.error(`[account-delete] Billing check failed for user ${user.id}:`, stripeErr && stripeErr.message);
      jsonError(req, res, 502, supportMsg);
      return;
    }
  }

  await deleteUserAccount(user.id);

  clearSession(res, req);
  sendJson(req, res, 200, { ok: true });
}

async function handleForgotPassword(req, res) {
  let body;
  try {
    body = await parseBody(req, 2 * 1024 * 1024);
  } catch (error) {
    jsonError(req, res, 400, error.message);
    return;
  }

  // Always return 200 to prevent email enumeration
  const genericResponse = { message: 'If an account exists with that email, a reset link has been sent.' };

  const email = normalizeEmail(body.email);
  const emailCheck = validateEmail(email);
  if (!emailCheck.valid) {
    sendJson(req, res, 200, genericResponse);
    return;
  }

  const userRow = await findUserAuthByEmail(email);
  if (!userRow || !userRow.password_hash) {
    sendJson(req, res, 200, genericResponse);
    return;
  }

  const crypto = require('node:crypto');
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

  await createPasswordResetToken({ userId: userRow.id, token, expiresAt });

  const resetUrl = `${APP_BASE_URL}/reset-password?token=${token}`;
  sendPasswordResetEmail(email, userRow.name, resetUrl).catch((err) => {
    console.error('[forgot-password] Email send failed:', err.message);
  });

  sendJson(req, res, 200, genericResponse);
}

async function handleResetPassword(req, res) {
  let body;
  try {
    body = await parseBody(req, 2 * 1024 * 1024);
  } catch (error) {
    jsonError(req, res, 400, error.message);
    return;
  }

  const token = String(body.token || '');
  const password = String(body.password || '');

  if (!token) {
    jsonError(req, res, 400, 'Reset token is required.');
    return;
  }

  const passwordCheck = validatePassword(password);
  if (!passwordCheck.valid) {
    jsonError(req, res, 400, passwordCheck.message);
    return;
  }

  const resetToken = await findValidResetToken(token);
  if (!resetToken) {
    jsonError(req, res, 400, 'Invalid or expired reset link. Please request a new one.');
    return;
  }

  const hashed = hashPassword(password);
  await updateUserPassword({ userId: resetToken.user_id, passwordHash: hashed.hash, passwordSalt: hashed.salt });
  await markResetTokenUsed(resetToken.id);
  await deleteUserSessions(resetToken.user_id);

  sendJson(req, res, 200, { message: 'Password reset successfully. Please sign in with your new password.' });
}

async function handleAuthMe(req, res) {
  const auth = await getAuthContext(req);
  const user = auth?.user || null;
  // Strip internal Stripe IDs before sending to client
  let safeUser = null;
  if (user) {
    const { stripe_customer_id, stripe_subscription_id, ...rest } = user;
    safeUser = rest;
  }
  // Owner, family, staff and test accounts: mark this browser as internal for good, on both
  // orangutany.com and guide.orangutany.com, so Google Analytics can drop its visits (traffic_type).
  if (user && (isAdmin(user) || isInternalEmail(user.email))) {
    const prod = /orangutany\.com$/.test(String(req.headers.host || '').split(':')[0]);
    const prev = res.getHeader('Set-Cookie');
    res.setHeader('Set-Cookie', [...(prev ? [].concat(prev) : []), `orangutany_internal=1; Path=/; Max-Age=315360000; SameSite=Lax${prod ? '; Domain=.orangutany.com; Secure' : ''}`]);
  }
  sendJson(req, res, 200, { user: safeUser, isAdmin: user ? isAdmin(user) : false });
}

function handleGoogleStart(req, res, url) {
  if (!isGoogleAuthConfigured()) {
    jsonError(req, res, 503, 'Google OAuth is not configured.');
    return;
  }

  const state = createId();
  const returnTo = sanitizeReturnPath(url.searchParams.get('returnTo') || '/', '/');
  createOAuthState(state, returnTo);

  const authUrl = buildGoogleAuthUrl({
    clientId: GOOGLE_CLIENT_ID,
    redirectUri: GOOGLE_REDIRECT_URI,
    state
  });

  redirect(req, res, authUrl);
}

async function handleGoogleCallback(req, res, url) {
  const state = url.searchParams.get('state');
  const code = url.searchParams.get('code');
  const authError = url.searchParams.get('error');

  if (authError) {
    redirect(req, res, '/?error=google_auth_denied');
    return;
  }

  if (!state || !code || state.startsWith('native:')) {
    redirect(req, res, '/?error=google_auth_invalid');
    return;
  }

  const stateValue = consumeOAuthState(state);
  if (!stateValue) {
    redirect(req, res, '/?error=google_auth_state');
    return;
  }

  if (!isGoogleAuthConfigured()) {
    redirect(req, res, '/?error=google_auth_unavailable');
    return;
  }

  let profile;
  try {
    const tokens = await exchangeCodeForTokens({
      code,
      clientId: GOOGLE_CLIENT_ID,
      clientSecret: GOOGLE_CLIENT_SECRET,
      redirectUri: GOOGLE_REDIRECT_URI
    });
    profile = await fetchGoogleProfile(tokens.access_token);
  } catch {
    redirect(req, res, '/?error=google_auth_failed');
    return;
  }

  if (!profile.email || !profile.sub) {
    redirect(req, res, '/?error=google_profile_invalid');
    return;
  }

  const user = await signInGoogleProfile(req, res, profile, 'google');
  if (!user) {
    redirect(req, res, '/?error=google_auth_failed');
    return;
  }
  redirect(req, res, sanitizeReturnPath(stateValue.returnTo || '/', '/'));
}

/**
 * Find, link or create the account for a Google profile and start a session. Shared by the website
 * and the app, so one Google account is always one Orangutany account. Returns the user or null.
 */
async function signInGoogleProfile(req, res, profile, method) {
  let user = await findUserAuthByGoogleSub(profile.sub);
  if (!user) {
    const existingByEmail = await findUserAuthByEmail(normalizeEmail(profile.email));
    if (existingByEmail) {
      await attachGoogleIdentity({
        userId: existingByEmail.id,
        googleSub: profile.sub,
        emailVerified: profile.emailVerified
      });
      if (profile.name && !existingByEmail.name) {
        await updateUserName({ userId: existingByEmail.id, name: profile.name });
      }
      user = await findUserAuthByGoogleSub(profile.sub);
    } else {
      await createUser({
        email: normalizeEmail(profile.email),
        name: profile.name,
        passwordHash: null,
        passwordSalt: null,
        googleSub: profile.sub,
        emailVerified: profile.emailVerified
      });
      user = await findUserAuthByGoogleSub(profile.sub);
    }
  }

  if (!user) return null;

  const sessionId = createId();
  await createSession({
    sessionId,
    userId: user.id,
    expiresAt: computeSessionExpiryIso(),
    ip: getClientIp(req),
    userAgent: String(req.headers['user-agent'] || '')
  });
  setSession(res, req, sessionId);
  writeAuditLog({ eventType: 'login', userId: user.id, userEmail: user.email, details: { method }, ip: getClientIp(req) }).catch(() => {});
  return user;
}

// Native app sign-in, step 1: a one-time nonce that Google signs into the ID token.
function handleNativeGoogleStart(req, res) {
  if (!isGoogleAuthConfigured()) {
    jsonError(req, res, 503, 'Google sign-in is not available right now.');
    return;
  }
  const nonce = createId();
  createOAuthState(`native:${nonce}`, '/');
  sendJson(req, res, 200, { clientId: GOOGLE_CLIENT_ID, nonce });
}

// Step 2: verify the token (signature, audience, issuer, expiry, nonce, verified email), then sign in.
async function handleNativeGoogleFinish(req, res) {
  if (!isGoogleAuthConfigured()) {
    jsonError(req, res, 503, 'Google sign-in is not available right now.');
    return;
  }
  let body;
  try { body = await parseBody(req, 16 * 1024); } catch { jsonError(req, res, 400, 'Bad request.'); return; }
  const nonce = typeof body?.nonce === 'string' ? body.nonce : '';
  const fail = (reason) => {
    // Reason code only: never the token or anything from it.
    console.error(`[auth] native google sign-in refused reason=${reason}`);
    jsonError(req, res, 401, 'Google sign-in did not work. Please try again.');
  };
  // Single use: the nonce is spent whether or not the token turns out to be valid.
  if (!nonce || !consumeOAuthState(`native:${nonce}`)) { fail('unknown_nonce'); return; }

  let profile;
  try {
    profile = await verifyGoogleIdToken(body.idToken, { clientId: GOOGLE_CLIENT_ID, nonce });
  } catch (error) {
    const reason = String(error?.message || '');
    fail(/^[a-z_]+$/.test(reason) ? reason : 'keys_unavailable');
    return;
  }
  const user = await signInGoogleProfile(req, res, profile, 'google_native');
  if (!user) { fail('no_account'); return; }
  sendJson(req, res, 200, { user: await getPublicUser(user.id) });
}

async function handleUserUploads(req, res, url) {
  const auth = await getAuthContext(req);
  if (!auth?.user?.id) {
    jsonError(req, res, 401, 'Authentication required.');
    return;
  }

  const limit = Number(url.searchParams.get('limit') || 20);
  const uploads = await listUserUploads(auth.user.id, limit);
  sendJson(req, res, 200, { uploads });
}

function handleAuthConfig(req, res) {
  sendJson(req, res, 200, {
    googleAuthEnabled: isGoogleAuthConfigured()
  });
}

async function handleUserUploadDetail(req, res, url) {
  const auth = await getAuthContext(req);
  if (!auth?.user?.id) {
    jsonError(req, res, 401, 'Authentication required.');
    return;
  }

  const uploadId = decodeURIComponent(url.pathname.slice('/api/user/uploads/'.length)).trim();
  if (!uploadId) {
    jsonError(req, res, 400, 'Upload ID is required.');
    return;
  }

  const upload = await getUserUploadDetail(auth.user.id, uploadId);
  if (!upload) {
    jsonError(req, res, 404, 'Saved upload not found.');
    return;
  }

  // Re-enrich look-alikes from current species-lookup.json (stored raw_json may have stale imageUrls)
  if (Array.isArray(upload.matches)) {
    for (const match of upload.matches) {
      const guideEntry = SPECIES_LOOKUP[match.scientificName?.toLowerCase()];
      if (guideEntry?.lookAlikes?.length > 0) {
        match.lookAlikes = guideEntry.lookAlikes.slice(0, 5);
      }
      if (guideEntry) {
        match.guideUrl = `https://guide.orangutany.com/mushrooms/${guideEntry.slug}`;
        match.guideHeroImage = guideEntry.heroImage || null;
      }
    }
  }

  const photoRoles = Array.isArray(upload.images) ? upload.images.map((image) => image.role || 'extra') : [];
  const uploadGuidance = buildUploadGuidance(photoRoles, photoRoles.length);
  const consistencyCheck = {
    likelyMixed: Boolean(upload.mixedSpecies),
    message: upload.consistencyMessage || 'Saved consistency summary not available.',
    perPhoto: []
  };

  sendJson(req, res, 200, {
    upload: {
      ...upload,
      uploadGuidance,
      consistencyCheck
    }
  });
}

async function handleStripeCheckout(req, res) {
  if (!stripe || !STRIPE_PRICE_ID) {
    jsonError(req, res, 503, 'Stripe is not configured.');
    return;
  }
  const auth = await getAuthContext(req);
  if (!auth?.user) { jsonError(req, res, 401, 'Authentication required.'); return; }

  const body = typeof req.body === 'object' ? req.body : {};
  const plan = body.plan; // must be explicit: no default (Doof review #82)
  // Only known plans; never silently turn an unknown or unavailable plan into a monthly
  // subscription (Doof review #73).
  if (plan !== 'monthly' && plan !== 'lifetime') { jsonError(req, res, 400, 'Unknown plan.'); return; }
  if (plan === 'lifetime' && !STRIPE_LIFETIME_PRICE_ID) { jsonError(req, res, 503, 'Lifetime plan is not available right now.'); return; }
  const isLifetime = plan === 'lifetime';
  const priceId = isLifetime ? STRIPE_LIFETIME_PRICE_ID : STRIPE_PRICE_ID;

  // Prevent duplicate purchases
  if (auth.user.tier === 'pro_lifetime') {
    jsonError(req, res, 400, 'You already have lifetime access.');
    return;
  }
  if (auth.user.tier === 'pro' && !isLifetime) {
    jsonError(req, res, 400, 'You already have an active Pro subscription.');
    return;
  }

  let customerId = auth.user.stripe_customer_id;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: auth.user.email,
      name: auth.user.name || undefined,
      metadata: { userId: String(auth.user.id) },
    });
    customerId = customer.id;
    await setUserStripeCustomer(auth.user.id, customerId);
  }

  const sessionParams = {
    mode: isLifetime ? 'payment' : 'subscription',
    customer: customerId,
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: `${APP_BASE_URL}/?upgraded=1&plan=${encodeURIComponent(plan)}`,
    cancel_url: `${APP_BASE_URL}/`,
    metadata: { userId: String(auth.user.id), plan },
  };
  if (!isLifetime) {
    sessionParams.subscription_data = {
      metadata: { userId: String(auth.user.id) },
    };
  }

  const session = await stripe.checkout.sessions.create(sessionParams);
  sendJson(req, res, 200, { url: session.url });
}

async function handleStripePortal(req, res) {
  if (!stripe) { jsonError(req, res, 503, 'Stripe is not configured.'); return; }
  const auth = await getAuthContext(req);
  if (!auth?.user) { jsonError(req, res, 401, 'Authentication required.'); return; }
  if (!auth.user.stripe_customer_id) { jsonError(req, res, 400, 'No billing account found.'); return; }
  if (auth.user.tier !== 'pro' && auth.user.tier !== 'pro_lifetime') { jsonError(req, res, 400, 'No active membership.'); return; }

  const session = await stripe.billingPortal.sessions.create({
    customer: auth.user.stripe_customer_id,
    return_url: `${APP_BASE_URL}/account/billing`,
  });
  sendJson(req, res, 200, { url: session.url });
}

async function handleCancelSubscription(req, res) {
  if (!stripe) { jsonError(req, res, 503, 'Stripe is not configured.'); return; }
  const auth = await getAuthContext(req);
  if (!auth?.user) { jsonError(req, res, 401, 'Authentication required.'); return; }
  if (!auth.user.stripe_subscription_id) { jsonError(req, res, 400, 'No active subscription to cancel.'); return; }
  if (auth.user.tier !== 'pro') { jsonError(req, res, 400, 'Only monthly subscriptions can be cancelled.'); return; }

  try {
    // Cancel at period end — the member keeps the Pro time they already paid
    // for. The customer.subscription.deleted webhook performs the actual
    // downgradeUser when the paid period expires (existing handler).
    const sub = await stripe.subscriptions.update(auth.user.stripe_subscription_id, {
      cancel_at_period_end: true,
    });
    const accessUntil = sub.current_period_end
      ? new Date(sub.current_period_end * 1000).toISOString()
      : null;
    writeAuditLog({ eventType: 'tier_change', userId: auth.user.id, userEmail: auth.user.email, details: { tier: 'pro', reason: 'user_cancelled_at_period_end', accessUntil }, ip: getClientIp(req) }).catch(() => {});
    console.log(`[stripe] User ${auth.user.id} cancelled subscription ${auth.user.stripe_subscription_id} at period end (access until ${accessUntil})`);
    if (auth.user.email) {
      sendCancellationEmail(auth.user.email, auth.user.name, accessUntil).catch(() => {});
    }
    sendJson(req, res, 200, { success: true, tier: 'pro', accessUntil });
  } catch (err) {
    console.error('[cancel-subscription] Error:', err.message);
    jsonError(req, res, 500, 'Failed to cancel subscription. Please try again.');
  }
}

function parseRawBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) { req.destroy(); reject(new Error('Payload too large')); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function handleStripeWebhook(req, res) {
  if (!stripe || !STRIPE_WEBHOOK_SECRET) {
    res.writeHead(503); res.end('Stripe not configured'); return;
  }

  let rawBody;
  try { rawBody = await parseRawBody(req); } catch { res.writeHead(400); res.end('Bad request'); return; }

  let event;
  try {
    const sig = req.headers['stripe-signature'];
    event = stripe.webhooks.constructEvent(rawBody, sig, STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error('[stripe] Webhook signature verification failed:', err.message);
    res.writeHead(400); res.end('Invalid signature'); return;
  }

  try {
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object;
      const userId = Number(session.metadata?.userId);
      const plan = session.metadata?.plan || 'monthly';
      if (!userId) {
        console.log(`[stripe] WARNING: webhook missing userId in metadata, sessionId=${session.id}`);
      }
      if (userId) {
        const isLifetime = plan === 'lifetime' || session.mode === 'payment';
        const tier = isLifetime ? 'pro_lifetime' : 'pro';
        const subId = session.subscription ? String(session.subscription) : null;

        // Cancel existing monthly subscription when upgrading to lifetime
        if (isLifetime) {
          const existingUser = await getPublicUser(userId);
          if (existingUser?.stripe_subscription_id) {
            try {
              await stripe.subscriptions.cancel(existingUser.stripe_subscription_id);
              console.log(`[stripe] Cancelled monthly sub ${existingUser.stripe_subscription_id} for lifetime upgrade user ${userId}`);
            } catch (cancelErr) {
              console.error(`[stripe] Failed to cancel existing sub for user ${userId}:`, cancelErr.message);
            }
          }
        }

        // For monthly subs, get period end for membership_expires_at
        let expiresAt = null;
        if (!isLifetime && subId && stripe) {
          try {
            const sub = await stripe.subscriptions.retrieve(subId);
            if (sub.current_period_end) {
              expiresAt = new Date(sub.current_period_end * 1000).toISOString();
            }
          } catch { /* non-critical */ }
        }

        await setUserSubscription(userId, subId, tier, expiresAt);
        await createPaymentRecord({
          userId,
          stripeSubscriptionId: subId,
          amountCents: session.amount_total || (isLifetime ? 4999 : 799),
          currency: session.currency || 'usd',
          status: isLifetime ? 'lifetime' : 'active',
          stripeSessionId: session.id,
        });
        console.log(`[stripe] User ${userId} upgraded to ${tier}`);
        writeAuditLog({ eventType: 'tier_change', userId, details: { tier, plan, mode: session.mode, amountCents: session.amount_total } }).catch(() => {});
        writeAuditLog({ eventType: 'payment', userId, details: { amountCents: session.amount_total || (isLifetime ? 4999 : 799), currency: session.currency || 'usd', plan, status: isLifetime ? 'lifetime' : 'active' } }).catch(() => {});
        const upgradeUser = await getPublicUser(userId);
        if (upgradeUser?.email) {
          if (isLifetime) {
            sendLifetimeUpgradeEmail(upgradeUser.email, upgradeUser.name).catch(() => {});
          } else {
            sendUpgradeEmail(upgradeUser.email, upgradeUser.name).catch(() => {});
          }
        }
      }
    } else if (event.type === 'customer.subscription.deleted' || event.type === 'customer.subscription.updated') {
      const sub = event.data.object;
      const customerId = sub.customer;
      const user = await findUserByStripeCustomerId(String(customerId));
      if (user) {
        if (sub.status === 'active' || sub.status === 'trialing') {
          const expiresAt = sub.current_period_end ? new Date(sub.current_period_end * 1000).toISOString() : null;
          await setUserSubscription(user.id, sub.id, 'pro', expiresAt);
        } else if (sub.status === 'past_due' || sub.status === 'unpaid') {
          // Payment failed but subscription not yet cancelled — notify user to update card
          writeAuditLog({ eventType: 'tier_change', userId: user.id, userEmail: user.email, details: { tier: 'pro', reason: 'payment_failed_' + sub.status } }).catch(() => {});
          console.log(`[stripe] User ${user.id} payment failed — subscription ${sub.status}`);
          if (user.email) {
            sendPaymentFailedEmail(user.email, user.name).catch(() => {});
          }
        } else {
          // Check if user already has lifetime — this cancel is from the old monthly sub being replaced
          const currentUser = await getPublicUser(user.id);
          if (currentUser && currentUser.tier === 'pro_lifetime') {
            console.log(`[stripe] User ${user.id} monthly sub cancelled as part of lifetime upgrade — skipping downgrade`);
          } else {
            await downgradeUser(user.id);
            writeAuditLog({ eventType: 'tier_change', userId: user.id, userEmail: user.email, details: { tier: 'free', reason: 'subscription_' + sub.status } }).catch(() => {});
            console.log(`[stripe] User ${user.id} downgraded — subscription ${sub.status}`);
            if (user.email) {
              sendCancellationEmail(user.email, user.name).catch(() => {});
            }
          }
        }
      }
    } else if (event.type === 'invoice.payment_succeeded') {
      const invoice = event.data.object;
      // Skip initial subscription invoice — already recorded by checkout.session.completed
      if (invoice.billing_reason === 'subscription_create') {
        console.log(`[stripe] Skipping initial invoice ${invoice.id} — payment already recorded by checkout webhook`);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"received":true}');
        return;
      }
      const customerId = invoice.customer;
      const user = await findUserByStripeCustomerId(String(customerId));
      if (user) {
        await createPaymentRecord({
          userId: user.id,
          stripeSubscriptionId: String(invoice.subscription || ''),
          amountCents: invoice.amount_paid || 0,
          currency: invoice.currency || 'usd',
          status: 'paid',
        });
        // Update membership_expires_at on renewal
        if (invoice.subscription && stripe) {
          try {
            const sub = await stripe.subscriptions.retrieve(String(invoice.subscription));
            if (sub.current_period_end) {
              const expiresAt = new Date(sub.current_period_end * 1000).toISOString();
              await setUserSubscription(user.id, sub.id, user.tier || 'pro', expiresAt);
              console.log(`[stripe] Updated membership_expires_at for user ${user.id} to ${expiresAt}`);
            }
          } catch (subErr) {
            console.error(`[stripe] Failed to update membership expiry for user ${user.id}:`, subErr.message);
          }
        }
        writeAuditLog({ eventType: 'payment', userId: user.id, userEmail: user.email, details: { amountCents: invoice.amount_paid || 0, currency: invoice.currency || 'usd', type: 'renewal' } }).catch(() => {});
      }
    }
  } catch (err) {
    console.error(`[stripe] Error processing ${event.type}:`, err.message);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Webhook processing failed' }));
    return;
  }

  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end('{"received":true}');
}

async function runAbuseDetection(userId, userEmail, ip) {
  try {
    const flags = await checkAbusePatterns(userId, ip);
    for (const flag of flags) {
      await createAbuseFlag({ userId, ip, reason: flag.reason, metadata: flag.metadata });
      const adminEmails = [...ADMIN_EMAILS];
      if (adminEmails[0]) {
        sendAbuseAlertEmail(adminEmails[0], {
          userId, userEmail, ip, reason: flag.reason, metadata: flag.metadata,
        }).catch(() => {});
      }
    }
  } catch (err) {
    console.error('[abuse] Detection error:', err.message);
  }
}

async function handleIdentify(req, res) {
  if (!process.env.MUSHROOM_API_KEY) {
    console.error('[identify] identification key is not configured');
    sendJson(req, res, 500, { error: 'Identification is not available right now. Please try again later.' });
    return;
  }

  let body;
  try {
    body = await parseBody(req, IDENTIFY_BODY_MAX_BYTES);
  } catch (error) {
    sendJson(req, res, 400, { error: error.message });
    return;
  }

  const images = Array.isArray(body.images) ? body.images.filter((item) => typeof item === 'string' && item.trim()) : [];
  const photoRoles = Array.isArray(body.photoRoles) ? body.photoRoles.slice(0, images.length) : [];
  const imageMeta = Array.isArray(body.imageMeta) ? body.imageMeta.slice(0, images.length) : [];
  const uploadGuidance = buildUploadGuidance(photoRoles, images.length);
  const auth = await getAuthContext(req);
  const clientIp = getClientIp(req);

  if (images.length < 1 || images.length > MAX_UPLOAD_IMAGES) {
    sendJson(req, res, 400, { error: `Provide between 1 and ${MAX_UPLOAD_IMAGES} images.` });
    return;
  }

  const imageValidationError = validateImagePayload(images, imageMeta);
  if (imageValidationError) {
    sendJson(req, res, 400, { error: imageValidationError });
    return;
  }

  // Suspension check
  if (auth?.user) {
    const suspended = await isUserSuspended(auth.user.id);
    if (suspended) {
      jsonError(req, res, 403, 'Your account has been suspended. Contact support.');
      return;
    }
  }

  // Credit safety: a scan is RESERVED before any paid identification call.
  // Over the limit means no Kindwise request at all.
  let quotaInfo = null;
  let usageTier = 'anonymous';
  let userReservation = null;
  let anonReservation = null;
  const deviceIds = auth?.user ? [] : getDeviceIds(req);
  const deviceHeaders = auth?.user ? {} : deviceCookieHeader(req, deviceIds);

  if (auth?.user) {
    const tier = auth.user.tier || 'free';
    const isPro = tier === 'pro' || tier === 'pro_lifetime';
    usageTier = isPro ? 'pro' : 'free';
    const limit = isPro ? PRO_SCAN_DAILY_LIMIT : FREE_SCAN_LIMIT;
    userReservation = await reserveUserScan(auth.user.id, limit);
    if (!userReservation.ok) {
      const quota = await checkUserQuota(auth.user.id);
      quotaInfo = { tier, used: quota.used, limit: quota.limit, resetsAt: quota.resetsAt };
      if (isPro) {
        // Alert admins when a pro user hits their daily cap (fraud prevention)
        console.warn(`[quota] Pro user ${auth.user.id} hit daily cap of ${quota.limit}`);
        const adminEmails = [...ADMIN_EMAILS];
        if (adminEmails[0]) {
          sendAbuseAlertEmail(adminEmails[0], {
            userId: auth.user.id, userEmail: auth.user.email, ip: clientIp,
            reason: 'pro_daily_cap_hit',
            metadata: { tier, scansToday: quota.used, limit: quota.limit },
          }).catch(() => {});
        }
      }
      sendJson(req, res, 403, {
        error: isPro ? 'Please try again later.' : `You've reached your daily scan limit. Come back tomorrow or upgrade to Pro.`,
        quota_exceeded: true,
        quota: isPro ? { tier, used: quota.used, limit: null, resetsAt: quota.resetsAt } : quotaInfo
      });
      return;
    }
  } else {
    const keys = anonQuotaKeys(clientIp, deviceIds);
    anonReservation = await reserveAnonScan(keys);
    if (!anonReservation.ok) {
      const quota = await checkAnonQuotaKeys(keys);
      const reason = anonReservation.reason;
      if (reason === 'daily_cap') notifyAnonDailyCap();
      trackAndGeo('scan_quota_exceeded', null, { tier: 'anonymous', reason }, clientIp, req.headers['user-agent'] || null);
      sendJson(req, res, 403, {
        error: reason === 'daily_cap'
          ? 'Free scans are busy today. Create a free account to keep scanning.'
          : "You've used all free scans. Create a free account to keep scanning.",
        quota_exceeded: true,
        quota: { tier: 'anonymous', used: quota.used, limit: quota.limit, resetsAt: null, reason }
      }, deviceHeaders);
      return;
    }
    // Burst guard: even within the allowance, no more than a few scans a minute per IP.
    if (checkRateLimit(anonIdentifyBurstStore, clientIp, 60_000, ANON_IDENTIFY_PER_MINUTE).limited) {
      await releaseAnonScan(anonReservation).catch(() => {});
      sendJson(req, res, 429, { error: 'Too many scans at once. Please wait a minute and try again.' }, deviceHeaders);
      return;
    }
  }

  // Gives the scan back at most once, however many failure paths reach it.
  let reservationReleased = false;
  const releaseReservation = async () => {
    if (reservationReleased) return;
    reservationReleased = true;
    if (userReservation) await releaseUserScan(auth.user.id, userReservation).catch(() => {});
    if (anonReservation) await releaseAnonScan(anonReservation).catch(() => {});
  };

  const tStart = Date.now();
  let parsed;
  try {
    parsed = await requestIdentification(images, true);
  } catch (error) {
    // The request failed, so give the scan back.
    await releaseReservation();
    // An unusable 200 reply was still a call the provider handled and may be billed: log it as an
    // unconfirmed call (not a confirmed call, and not a user scan).
    if (error instanceof IdentifyError && PROVIDER_ANSWERED_REASONS.has(error.reason)) {
      recordKindwiseUsage(usageTier, { unconfirmedCalls: 1 }).catch(() => {});
    }
    // The browser gets a plain message; our log keeps a short, redacted reason.
    console.error('[identify] failed', identifyLogReason(error));
    sendJson(req, res, 502, { error: 'Identification is not available right now. Please try again.' }, deviceHeaders);
    return;
  }
  let kindwiseCalls = 1;
  let unconfirmedCalls = 0;

  const tIdentified = Date.now();
  let matches;
  try {
    matches = normalizeMatches(parsed, uploadGuidance);
  } catch {
    // Should not happen after validation; if it does, treat it as an unusable reply.
    await releaseReservation();
    recordKindwiseUsage(usageTier, { unconfirmedCalls: 1 }).catch(() => {});
    console.error('[identify] failed', identifyLogReason(new IdentifyError('bad_shape')));
    sendJson(req, res, 502, { error: 'Identification is not available right now. Please try again.' }, deviceHeaders);
    return;
  }
  if (!matches.length) {
    // Paid call was made: the scan stays counted (stops repeat junk uploads).
    recordKindwiseUsage(usageTier, { calls: kindwiseCalls, scans: usageTier === 'anonymous' ? 0 : 1 }).catch(() => {});
    sendJson(req, res, 502, { error: 'No match found. Try different photos.' }, deviceHeaders);
    return;
  }

  // The steps below are independent, so they run at the same time rather than
  // one after another: map-key lookup, quota bookkeeping and (only when the
  // top match is uncertain, and only for signed-in users) the per-photo check.
  const gbifDone = resolveAcceptedGbifIds(matches);
  const quotaDone = (async () => {
    if (auth?.user) {
      const tier = auth.user.tier || 'free';
      const updated = await checkUserQuota(auth.user.id);
      quotaInfo = { tier, used: updated.used, limit: updated.limit, resetsAt: updated.resetsAt };
      // Log scan and fire-and-forget abuse detection
      logScan(auth.user.id, clientIp).catch(() => {});
      runAbuseDetection(auth.user.id, auth.user.email, clientIp).catch(() => {});
    } else {
      const updated = await checkAnonQuotaKeys(anonQuotaKeys(clientIp, deviceIds));
      quotaInfo = { tier: 'anonymous', used: updated.used, limit: updated.limit };
    }
  })();
  const consistencyDone = !auth?.user
    ? Promise.resolve(null)
    : shouldRunConsistencyCheck(images, matches)
      ? runConsistencyCheck(images, (kind) => { if (kind === 'unconfirmed') unconfirmedCalls += 1; else kindwiseCalls += 1; }).catch(() => null)
      : Promise.resolve({
          likelyMixed: false,
          message: 'Photo consistency check skipped because the top match was already high-confidence and clearly ahead.',
          perPhoto: []
        });
  const [, , consistencyResult] = await Promise.all([gbifDone, quotaDone, consistencyDone]);
  res.setHeader('Server-Timing', `identify;dur=${tIdentified - tStart}, enrich;dur=${Date.now() - tIdentified}`);
  recordKindwiseUsage(usageTier, { calls: kindwiseCalls, unconfirmedCalls, scans: usageTier === 'anonymous' ? 0 : 1 }).catch(() => {});

  const consistencyCheck = consistencyResult;

  let uploadId = null;
  try {
    uploadId = await createUploadRecord({
      userId: auth?.user?.id || null,
      sessionId: auth?.sessionId || null,
      images,
      imageMeta,
      photoRoles,
      matches,
      consistencyCheck
    });
  } catch {
    // For logged-in users, fail hard — they expect saved scans
    if (auth?.user?.id) {
      sendJson(req, res, 500, { error: 'Failed to persist upload record.' });
      return;
    }
    // For anonymous, continue without saving — scan still works
  }

  const topMatch = matches[0];
  trackAndGeo('scan', auth?.user?.id || null, {
    imageCount: images.length,
    species: topMatch?.scientificName,
    confidence: topMatch?.score,
    uploadId: uploadId || null
  }, clientIp, req.headers['user-agent'] || null);

  sendJson(req, res, 200, { matches, uploadGuidance, consistencyCheck, uploadId, quota: quotaInfo }, deviceHeaders);
}

function handleDesignTokens(req, res) {
  fs.readFile(TOKEN_FILE, 'utf8', (err, data) => {
    if (err) {
      sendJson(req, res, 500, { error: 'Unable to load design tokens.' });
      return;
    }

    try {
      const tokens = JSON.parse(data);
      sendJson(req, res, 200, tokens);
    } catch {
      sendJson(req, res, 500, { error: 'Invalid token format.' });
    }
  });
}

function resolvePublicPath(urlPathname) {
  const safePath = path.normalize(urlPathname).replace(/^\/+/, '');
  const filePath = path.join(PUBLIC_DIR, safePath || 'index.html');
  if (!filePath.startsWith(PUBLIC_DIR)) return null;
  return filePath;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  res.setHeader('X-Request-Id', requestId);
  // eslint-disable-next-line no-console
  console.log(`[${new Date().toISOString()}] ${requestId} ${req.method} ${url.pathname}`);
  try {

  if (req.method === 'GET' && url.pathname === '/healthz') {
    sendJson(req, res, 200, {
      status: 'ok',
      service: 'amushroom',
      baseUrl: APP_BASE_URL,
      timestamp: new Date().toISOString(),
      uptimeSec: Math.round(process.uptime())
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/readyz') {
    const ready = Boolean(process.env.MUSHROOM_API_KEY);
    sendJson(req, res, ready ? 200 : 503, {
      status: ready ? 'ready' : 'not_ready',
      checks: {
        apiKeyConfigured: ready,
        databaseReady: dbInitialized,
        dbError: dbInitError ? String(dbInitError) : null
      }
    });
    return;
  }

  // Cover image endpoint — exempt from rate limit (loaded as <img src> for every history row)
  if (req.method === 'GET' && url.pathname.startsWith('/api/uploads/') && url.pathname.endsWith('/cover-image')) {
    const batchId = decodeURIComponent(url.pathname.slice('/api/uploads/'.length, -'/cover-image'.length)).trim();
    const row = await getCoverImageBlob(batchId);
    if (!(await canViewUserImage(req, row))) { res.writeHead(404, { 'Cache-Control': 'no-store' }); res.end('Not found'); return; }
    if (!row) { res.writeHead(404); res.end('Not found'); return; }
    const blob = row.image_blob instanceof ArrayBuffer ? Buffer.from(row.image_blob) : Buffer.isBuffer(row.image_blob) ? row.image_blob : Buffer.from(row.image_blob);
    res.writeHead(200, { 'Content-Type': row.mime_type || 'image/jpeg', 'Cache-Control': 'private, no-store', 'Vary': 'Cookie' });
    res.end(blob);
    return;
  }

  // Per-image endpoint — exempt from rate limit (loaded as <img src> in saved-scan detail view)
  if (req.method === 'GET' && url.pathname.startsWith('/api/images/')) {
    const imageId = decodeURIComponent(url.pathname.slice('/api/images/'.length)).trim();
    if (!imageId || isNaN(Number(imageId))) { res.writeHead(400); res.end('Bad request'); return; }
    const row = await getImageBlob(imageId);
    if (!(await canViewUserImage(req, row))) { res.writeHead(404, { 'Cache-Control': 'no-store' }); res.end('Not found'); return; }
    if (!row) { res.writeHead(404); res.end('Not found'); return; }
    const imgBlob = row.image_blob instanceof ArrayBuffer ? Buffer.from(row.image_blob) : Buffer.isBuffer(row.image_blob) ? row.image_blob : Buffer.from(row.image_blob);
    res.writeHead(200, { 'Content-Type': row.mime_type || 'image/jpeg', 'Cache-Control': 'private, no-store', 'Vary': 'Cookie' });
    res.end(imgBlob);
    return;
  }

  // Global rate limit — 120 req/min per IP (excludes health checks and images above)
  if (!enforceRouteRateLimit(req, res, globalRateLimitStore, GLOBAL_RATE_LIMIT_WINDOW_MS, GLOBAL_RATE_LIMIT_MAX, 'Too many requests. Please slow down.')) {
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/ping') {
    sendJson(req, res, 200, {
      ok: true,
      dbReady: dbInitialized,
      dbError: dbInitError ? String(dbInitError) : null,
      uptime: Math.round(process.uptime()),
      tursoUrl: process.env.TURSO_DATABASE_URL ? process.env.TURSO_DATABASE_URL.replace(/\?.*/, '') : 'not set'
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/auth/config') {
    handleAuthConfig(req, res);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/quota') {
    const auth = await getAuthContext(req);
    if (auth?.user) {
      const rawTier = auth.user.tier || 'free';
      const tier = rawTier === 'pro_lifetime' ? 'pro' : rawTier;
      const q = await checkUserQuota(auth.user.id);
      sendJson(req, res, 200, { tier, used: q.used, limit: q.limit, resetsAt: q.resetsAt });
    } else {
      const deviceIds = getDeviceIds(req);
      const q = await checkAnonQuotaKeys(anonQuotaKeys(getClientIp(req), deviceIds));
      // When today's shared budget is used up, report the visitor as out of scans
      // so the page shows the sign-up card instead of letting them try.
      const used = q.capReached ? q.limit : q.used;
      sendJson(req, res, 200, { tier: 'anonymous', used, limit: q.limit, resetsAt: null, reason: q.capReached ? 'daily_cap' : null }, deviceCookieHeader(req, deviceIds));
    }
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/auth/me') {
    await handleAuthMe(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/register') {
    if (!requireSameOrigin(req, res)) return;
    if (
      AUTH_RATE_LIMIT_ENABLED &&
      !enforceRouteRateLimit(
        req,
        res,
        authRateLimitStore,
        AUTH_RATE_LIMIT_WINDOW_MS,
        AUTH_RATE_LIMIT_MAX,
        'Too many authentication attempts. Please try again later.'
      )
    ) {
      return;
    }
    await handleAuthRegister(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/login') {
    if (!requireSameOrigin(req, res)) return;
    if (
      AUTH_RATE_LIMIT_ENABLED &&
      !enforceRouteRateLimit(
        req,
        res,
        authRateLimitStore,
        AUTH_RATE_LIMIT_WINDOW_MS,
        AUTH_RATE_LIMIT_MAX,
        'Too many authentication attempts. Please try again later.'
      )
    ) {
      return;
    }
    await handleAuthLogin(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/logout') {
    if (!requireSameOrigin(req, res)) return;
    await handleAuthLogout(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/account/delete') {
    if (!requireSameOrigin(req, res)) return;
    await handleDeleteAccount(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/forgot-password') {
    if (!requireSameOrigin(req, res)) return;
    if (
      AUTH_RATE_LIMIT_ENABLED &&
      !enforceRouteRateLimit(
        req,
        res,
        authRateLimitStore,
        AUTH_RATE_LIMIT_WINDOW_MS,
        AUTH_RATE_LIMIT_MAX,
        'Too many requests. Please try again later.'
      )
    ) {
      return;
    }
    await handleForgotPassword(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/reset-password') {
    if (!requireSameOrigin(req, res)) return;
    if (
      AUTH_RATE_LIMIT_ENABLED &&
      !enforceRouteRateLimit(
        req,
        res,
        authRateLimitStore,
        AUTH_RATE_LIMIT_WINDOW_MS,
        AUTH_RATE_LIMIT_MAX,
        'Too many requests. Please try again later.'
      )
    ) {
      return;
    }
    await handleResetPassword(req, res);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/auth/google') {
    if (
      AUTH_RATE_LIMIT_ENABLED &&
      !enforceRouteRateLimit(
        req,
        res,
        authRateLimitStore,
        AUTH_RATE_LIMIT_WINDOW_MS,
        AUTH_RATE_LIMIT_MAX,
        'Too many authentication attempts. Please try again later.'
      )
    ) {
      return;
    }
    handleGoogleStart(req, res, url);
    return;
  }

  if (req.method === 'POST' && (url.pathname === '/api/auth/google/native/start' || url.pathname === '/api/auth/google/native')) {
    if (!requireSameOrigin(req, res)) return;
    if (
      AUTH_RATE_LIMIT_ENABLED &&
      !enforceRouteRateLimit(
        req,
        res,
        authRateLimitStore,
        AUTH_RATE_LIMIT_WINDOW_MS,
        AUTH_RATE_LIMIT_MAX,
        'Too many authentication attempts. Please try again later.'
      )
    ) {
      return;
    }
    if (url.pathname.endsWith('/start')) handleNativeGoogleStart(req, res);
    else await handleNativeGoogleFinish(req, res);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/auth/google/callback') {
    await handleGoogleCallback(req, res, url);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/user/uploads') {
    await handleUserUploads(req, res, url);
    return;
  }

  if (req.method === 'GET' && url.pathname.startsWith('/api/user/uploads/')) {
    await handleUserUploadDetail(req, res, url);
    return;
  }

  if (req.method === 'PATCH' && url.pathname.startsWith('/api/user/uploads/') && url.pathname.endsWith('/story')) {
    if (!requireSameOrigin(req, res)) return;
    const auth = await getAuthContext(req);
    if (!auth?.user) { jsonError(req, res, 401, 'Not authenticated.'); return; }
    const uploadId = decodeURIComponent(url.pathname.slice('/api/user/uploads/'.length, -'/story'.length)).trim();
    let body;
    try { body = await parseBody(req, 4 * 1024); } catch { jsonError(req, res, 400, 'Bad request.'); return; }
    const story = typeof body.story === 'string' ? body.story.slice(0, 500) : null;
    await updateUploadStory({ uploadId, userId: auth.user.id, story });
    sendJson(req, res, 200, { ok: true });
    return;
  }

  // Feedback submission
  if (req.method === 'POST' && url.pathname === '/api/feedback') {
    let body;
    try { body = await parseBody(req, 8 * 1024); } catch { jsonError(req, res, 400, 'Bad request.'); return; }
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : '';
    if (!message) { jsonError(req, res, 400, 'Message is required.'); return; }
    const auth = await getAuthContext(req);
    const alsoEmail = body.alsoEmail === true;
    const ip = getClientIp(req);
    await insertFeedback({
      userId: auth?.user?.id || null,
      email: auth?.user?.email || (typeof body.email === 'string' ? body.email.slice(0, 200) : null),
      name: auth?.user?.name || null,
      message,
      alsoEmail,
      ip,
    });
    // Notify admin
    const adminEmails = (process.env.ADMIN_EMAILS || '').split(',').map(e => e.trim()).filter(Boolean);
    if (adminEmails[0]) {
      sendFeedbackNotification(adminEmails[0], {
        name: auth?.user?.name || null,
        email: auth?.user?.email || body.email || null,
        message,
        ip,
      }).catch(() => {});
    }
    sendJson(req, res, 200, { ok: true });
    return;
  }

  // Newsletter subscription (accepts cross-origin from guide.orangutany.com)
  if (req.method === 'OPTIONS' && url.pathname === '/api/newsletter') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': 'https://guide.orangutany.com',
      'Access-Control-Allow-Methods': 'POST',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    });
    res.end();
    return;
  }
  if (req.method === 'POST' && url.pathname === '/api/newsletter') {
    res.setHeader('Access-Control-Allow-Origin', 'https://guide.orangutany.com');
    // Newsletter-specific rate limit: 5 submissions per 15 minutes per IP
    if (!enforceRouteRateLimit(req, res, newsletterRateLimitStore, 15 * 60 * 1000, 5, 'Too many signup attempts. Please try again later.')) return;
    let body;
    try { body = await parseBody(req, 4 * 1024); } catch { jsonError(req, res, 400, 'Bad request.'); return; }
    // Honeypot: if the hidden "website" field is filled, silently accept (bot trap)
    if (body.website) { sendJson(req, res, 200, { ok: true }); return; }
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!email || !validateEmail(email).valid) { jsonError(req, res, 400, 'Valid email is required.'); return; }
    // Reject disposable/suspicious email patterns
    const emailDomain = email.split('@')[1] || '';
    const disposableDomains = ['mailinator.com', 'guerrillamail.com', 'tempmail.com', 'throwaway.email', 'yopmail.com', 'sharklasers.com', 'guerrillamailblock.com', 'grr.la', 'dispostable.com', 'trashmail.com'];
    if (disposableDomains.includes(emailDomain)) { jsonError(req, res, 400, 'Please use a real email address.'); return; }
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
    // Reject names that look like bot spam (URLs, excessive special chars)
    if (name && (/https?:\/\//.test(name) || /[<>{}]/.test(name))) { sendJson(req, res, 200, { ok: true }); return; }
    const country = typeof body.country === 'string' ? body.country.trim().slice(0, 100) : '';
    try {
      const result = await addNewsletterSubscriber(email, name, country);
      if (result.alreadySubscribed) {
        sendJson(req, res, 200, { ok: true, alreadySubscribed: true });
        return;
      }
      sendNewsletterWelcomeEmail(email, name).catch(() => {});
      sendJson(req, res, 200, { ok: true });
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[newsletter] subscription error:', err);
      jsonError(req, res, 500, 'Something went wrong.');
    }
    return;
  }

  // Newsletter unsubscribe — simple GET with email param (for email link clicks)
  // One-click unsubscribe (RFC 8058): mail providers POST to the List-Unsubscribe URL.
  if (req.method === 'POST' && url.pathname === '/api/newsletter/unsubscribe') {
    const email = url.searchParams.get('email');
    if (email) {
      try { await unsubscribeNewsletter(email); } catch (err) { console.error('[newsletter] one-click unsubscribe error:', err); }
    }
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Unsubscribed');
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/newsletter/unsubscribe') {
    const email = url.searchParams.get('email');
    if (!email) {
      res.writeHead(400, { 'Content-Type': 'text/html' });
      res.end('<html><body style="background:#0e1a0e;color:#f0e4cc;font-family:sans-serif;text-align:center;padding:60px"><h2>Invalid unsubscribe link.</h2></body></html>');
      return;
    }
    try {
      await unsubscribeNewsletter(email);
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><body style="background:#0e1a0e;color:#f0e4cc;font-family:sans-serif;text-align:center;padding:60px"><h2>You have been unsubscribed.</h2><p style="color:#c4b49a">You will no longer receive the Orangutany Quarterly. We\'re sorry to see you go.</p></body></html>');
    } catch (err) {
      console.error('[newsletter] unsubscribe error:', err);
      res.writeHead(500, { 'Content-Type': 'text/html' });
      res.end('<html><body style="background:#0e1a0e;color:#f0e4cc;font-family:sans-serif;text-align:center;padding:60px"><h2>Something went wrong.</h2><p style="color:#c4b49a">Please try again or reply to any newsletter email to unsubscribe.</p></body></html>');
    }
    return;
  }

  // Stripe webhook — must use raw body, not parsed JSON
  if (req.method === 'POST' && url.pathname === '/api/stripe/webhook') {
    await handleStripeWebhook(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/stripe/create-checkout-session') {
    if (!requireSameOrigin(req, res)) return;
    let body;
    try { body = await parseBody(req, 4 * 1024); } catch { jsonError(req, res, 400, 'Bad request.'); return; }
    req.body = body;
    await handleStripeCheckout(req, res);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/stripe/portal-session') {
    await handleStripePortal(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/stripe/cancel-subscription') {
    if (!requireSameOrigin(req, res)) return;
    await handleCancelSubscription(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/identify') {
    if (!requireSameOrigin(req, res)) return;
    if (
      IDENTIFY_RATE_LIMIT_ENABLED &&
      !enforceRouteRateLimit(
        req,
        res,
        identifyRateLimitStore,
        RATE_LIMIT_WINDOW_MS,
        RATE_LIMIT_MAX,
        'Too many requests. Please wait and try again.'
      )
    ) {
      return;
    }

    await handleIdentify(req, res);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/design-tokens') {
    handleDesignTokens(req, res);
    return;
  }

  // First-party usage events. Accepts cross-origin posts from the guide (text/plain, so no preflight).
  if (req.method === 'OPTIONS' && url.pathname === '/api/track') {
    res.writeHead(204, { 'Access-Control-Allow-Origin': 'https://guide.orangutany.com', 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' });
    res.end();
    return;
  }
  if (req.method === 'POST' && url.pathname === '/api/track') {
    if (req.headers.origin === 'https://guide.orangutany.com') res.setHeader('Access-Control-Allow-Origin', 'https://guide.orangutany.com');
    if (!enforceRouteRateLimit(req, res, trackRateLimitStore, 60 * 1000, 120, 'Too many events.')) return;
    let body;
    try {
      body = await parseBody(req, 4 * 1024);
    } catch {
      sendJson(req, res, 400, { error: 'Bad request' });
      return;
    }
    const auth = await getAuthContext(req);
    const event = String(body.event || '').slice(0, 50);
    let metadata = body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata) ? body.metadata : null;
    if (metadata && JSON.stringify(metadata).length > 600) metadata = null;
    if (TRACK_EVENTS.has(event)) {
      trackAndGeo(event, auth?.user?.id || null, metadata, getClientIp(req), req.headers['user-agent'] || null);
    }
    sendJson(req, res, 200, { ok: true });
    return;
  }

  if (req.method === 'GET' && url.pathname.startsWith('/api/admin/')) {
    const auth = await getAuthContext(req);
    if (!auth?.user || !isAdmin(auth.user)) {
      jsonError(req, res, 404, 'Not found.');
      return;
    }
    const route = url.pathname.slice('/api/admin/'.length);
    const days = Number(url.searchParams.get('days') || 30);
    if (route === 'summary') {
      sendJson(req, res, 200, await getAnalyticsSummary());
    } else if (route === 'bots') {
      sendJson(req, res, 200, await getBotBreakdown(days));
    } else if (route === 'feature-usage') {
      sendJson(req, res, 200, await getFeatureUsage(days, [...ADMIN_EMAILS]));
    } else if (route === 'scan-credits') {
      sendJson(req, res, 200, await getKindwiseUsage());
    } else if (route === 'events') {
      sendJson(req, res, 200, { events: await getRecentEvents(Number(url.searchParams.get('limit') || 50)) });
    } else if (route === 'scans-by-day') {
      sendJson(req, res, 200, { data: await getScansByDay(days) });
    } else if (route === 'signups-by-day') {
      sendJson(req, res, 200, { data: await getSignupsByDay(days) });
    } else if (route === 'species') {
      sendJson(req, res, 200, { data: await getTopSpecies(days) });
    } else if (route === 'geo') {
      sendJson(req, res, 200, { data: await getGeoBreakdown(days) });
    } else if (route === 'page-views-by-day') {
      sendJson(req, res, 200, { data: await getPageViewsByDay(days) });
    } else if (route === 'funnel') {
      sendJson(req, res, 200, await getEventFunnel(days));
    } else if (route === 'feedback') {
      sendJson(req, res, 200, { feedback: await listFeedback(200) });
    } else if (route === 'abuse-flags') {
      sendJson(req, res, 200, { flags: await listAbuseFlags(200), unresolvedCount: await getUnresolvedAbuseFlagCount() });
    } else if (route === 'revenue') {
      sendJson(req, res, 200, await getRevenueStats());
    } else if (route === 'newsletter') {
      const subscribers = await listNewsletterSubscribers();
      const stats = await getNewsletterStats();
      sendJson(req, res, 200, { subscribers, ...stats });
    } else if (route === 'instagram-post') {
      // POST /api/admin/instagram-post — trigger one Instagram post
      const pageToken = process.env.IG_PAGE_TOKEN;
      const igAccountId = process.env.IG_ACCOUNT_ID;
      if (!pageToken || !igAccountId) {
        sendJson(req, res, 503, { ok: false, error: 'IG_PAGE_TOKEN or IG_ACCOUNT_ID not configured on server.' });
        return;
      }
      try {
        const result = await runOnePost({ pageToken, igAccountId });
        if (!result) {
          sendJson(req, res, 200, { ok: true, posted: false, message: 'No eligible candidates to post.' });
        } else {
          sendJson(req, res, 200, { ok: true, posted: true, ...result });
        }
      } catch (err) {
        console.error('[admin] instagram-post failed:', err.message);
        sendJson(req, res, 500, { ok: false, error: 'Operation failed' });
      }
    } else if (route === 'instagram-posts') {
      // GET /api/admin/instagram-posts — list recent posts
      sendJson(req, res, 200, { posts: await listPosted(50) });
    } else if (route === 'test-email') {
      const to = auth.user.email;
      try {
        const id = await sendTestEmail(to);
        sendJson(req, res, 200, { ok: true, to, id });
      } catch (err) {
        console.error('[admin] test-email failed:', err.message);
        sendJson(req, res, 500, { ok: false, error: 'Operation failed' });
      }
    } else if (route === 'scan-log') {
      const limit = Math.min(Number(url.searchParams.get('limit') || 100), 500);
      const rows = await getRecentEvents(limit);
      const scanEvents = rows.filter(e => e.event === 'scan' || e.event === 'scan_quota_exceeded');
      // Backfill uploadId for older scans that don't have it in metadata
      const needsBackfill = scanEvents.filter(e => {
        if (!e.user_id) return false;
        let meta = {};
        try { meta = e.metadata ? JSON.parse(e.metadata) : {}; } catch { /* ignore */ }
        const uid = meta.uploadId;
        return !uid || uid === 'NONE' || uid === 'null';
      });
      const backfillMap = new Map();
      if (needsBackfill.length > 0) {
        const userIds = [...new Set(needsBackfill.map(e => e.user_id))];
        const batchMap = await getUserUploadBatches(userIds);
        for (const [uid, batches] of batchMap) backfillMap.set(uid, batches);
      }
      const scans = scanEvents.map(e => {
        let meta = {};
        try { meta = e.metadata ? JSON.parse(e.metadata) : {}; } catch { /* ignore */ }
        let uploadId = (meta.uploadId && meta.uploadId !== 'NONE' && meta.uploadId !== 'null') ? meta.uploadId : null;
        if (!uploadId && e.user_id && backfillMap.has(e.user_id)) {
          const batches = backfillMap.get(e.user_id);
          // Find closest batch by timestamp (within 60 seconds)
          const eventTime = new Date(e.created_at).getTime();
          let best = null;
          let bestDiff = Infinity;
          for (const b of batches) {
            const diff = Math.abs(new Date(b.createdAt).getTime() - eventTime);
            if (diff < bestDiff) { bestDiff = diff; best = b; }
          }
          if (best && bestDiff < 60000) uploadId = best.id;
        }
        return {
          id: e.id,
          userId: e.user_id,
          userName: e.user_name || null,
          userEmail: e.user_email || null,
          isAnonymous: !e.user_id,
          species: meta.species || null,
          confidence: meta.confidence || null,
          imageCount: meta.imageCount || null,
          uploadId,
          quotaExceeded: e.event === 'scan_quota_exceeded',
          country: e.country || null,
          city: e.city || null,
          createdAt: e.created_at,
        };
      });
      sendJson(req, res, 200, { scans });
    } else if (route === 'users') {
      sendJson(req, res, 200, { users: await listAllUsers(Number(url.searchParams.get('limit') || 100)) });
    } else if (route === 'user-scan-stats') {
      sendJson(req, res, 200, { users: await getUserScanStats() });
    } else if (route === 'visitors') {
      const visitors = await getVisitorBreakdown(days);
      const total = visitors.reduce((s, v) => s + v.hits, 0);
      const bots = visitors.filter(v => v.type === 'bot');
      const browsers = visitors.filter(v => v.type === 'browser');
      const unknown = visitors.filter(v => v.type === 'unknown' || v.type === 'other');
      sendJson(req, res, 200, {
        summary: {
          totalHits: total,
          botHits: bots.reduce((s, v) => s + v.hits, 0),
          browserHits: browsers.reduce((s, v) => s + v.hits, 0),
          unknownHits: unknown.reduce((s, v) => s + v.hits, 0),
          uniqueIPs: visitors.length
        },
        visitors
      });
    } else if (route === 'scan-gallery') {
      const limit = Number(url.searchParams.get('limit') || 200);
      sendJson(req, res, 200, { scans: await getAdminScanGallery(limit) });
    } else {
      jsonError(req, res, 404, 'Unknown admin endpoint.');
    }
    return;
  }

  if (req.method === 'POST' && url.pathname.startsWith('/api/admin/')) {
    const auth = await getAuthContext(req);
    if (!auth?.user || !isAdmin(auth.user)) {
      jsonError(req, res, 404, 'Not found.');
      return;
    }
    const route = url.pathname.slice('/api/admin/'.length);
    const flagMatch = route.match(/^abuse-flags\/(\d+)\/resolve$/);
    const suspendMatch = route.match(/^users\/(\d+)\/suspend$/);
    const unsuspendMatch = route.match(/^users\/(\d+)\/unsuspend$/);

    if (flagMatch) {
      await resolveAbuseFlag(Number(flagMatch[1]), auth.user.id);
      sendJson(req, res, 200, { ok: true });
    } else if (suspendMatch) {
      await suspendUser(Number(suspendMatch[1]));
      sendJson(req, res, 200, { ok: true });
    } else if (unsuspendMatch) {
      await unsuspendUser(Number(unsuspendMatch[1]));
      sendJson(req, res, 200, { ok: true });
    } else {
      jsonError(req, res, 404, 'Unknown admin endpoint.');
    }
    return;
  }

    // Dev fallback: serve old public/ files
  if (req.method === 'GET') {
    const pathname = url.pathname === '/' ? '/index.html' : url.pathname;
    const filePath = resolvePublicPath(pathname);
    if (!filePath) {
      sendJson(req, res, 403, { error: 'Forbidden' });
      return;
    }

    serveFile(req, res, filePath);
    return;
  }

  sendJson(req, res, 404, { error: 'Not found' });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(`[${new Date().toISOString()}] ${requestId} UNHANDLED ERROR in ${req.method} ${url.pathname}:`, err);
    if (!res.headersSent) {
      try { sendJson(req, res, 500, { error: 'Internal server error.' }); } catch { /* headers already sent */ }
    }
  }
});

// Always start listening — even if DB failed, /api/ping will report the error
server.listen(PORT, HOST, () => {
  // eslint-disable-next-line no-console
  console.log(`Orangutany running at http://${HOST}:${PORT}`);
});
dbReady.catch((err) => {
  // eslint-disable-next-line no-console
  console.error('[startup] DB initialization failed:', err);
});
