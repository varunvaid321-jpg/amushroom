const crypto = require('node:crypto');

// Verifies the Google ID token the Android app gets from the phone's account picker.
const GOOGLE_CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);
const CLOCK_SKEW_SEC = 60;
const MAX_TOKEN_LENGTH = 8192;
const KEY_REFETCH_MIN_MS = 60_000;

let keyCache = { keys: new Map(), expiresAt: 0, fetchedAt: 0 };
let inFlight = null;

async function fetchKeys() {
  const response = await fetch(GOOGLE_CERTS_URL, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error('certs_unavailable');
  const body = await response.json();
  const keys = new Map();
  for (const jwk of body.keys || []) {
    if (jwk.kid && jwk.kty === 'RSA' && (!jwk.use || jwk.use === 'sig')) {
      keys.set(jwk.kid, crypto.createPublicKey({ key: jwk, format: 'jwk' }));
    }
  }
  const maxAge = Number(/max-age=(\d+)/.exec(response.headers.get('cache-control') || '')?.[1] || 300);
  const now = Date.now();
  keyCache = { keys, expiresAt: now + maxAge * 1000, fetchedAt: now };
}

async function getKey(kid) {
  const now = Date.now();
  const fresh = now < keyCache.expiresAt;
  if (fresh && keyCache.keys.has(kid)) return keyCache.keys.get(kid);
  // An unknown key id refetches at most once a minute, so forged tokens cannot make us hammer Google.
  if (!fresh || now - keyCache.fetchedAt > KEY_REFETCH_MIN_MS) {
    inFlight ||= fetchKeys().finally(() => { inFlight = null; });
    await inFlight;
  }
  return keyCache.keys.get(kid);
}

const decodePart = (part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

/**
 * Returns { sub, email, name, emailVerified } or throws an Error whose message is a short reason code.
 * The token itself must never be logged.
 */
async function verifyGoogleIdToken(token, { clientId, nonce }) {
  if (!clientId || !nonce) throw new Error('not_configured');
  if (typeof token !== 'string' || token.length > MAX_TOKEN_LENGTH) throw new Error('malformed');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('malformed');

  let header;
  let claims;
  try {
    header = decodePart(parts[0]);
    claims = decodePart(parts[1]);
  } catch {
    throw new Error('malformed');
  }
  if (!header || !claims || typeof claims !== 'object') throw new Error('malformed');
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new Error('bad_algorithm');

  const key = await getKey(header.kid);
  if (!key) throw new Error('unknown_key');
  const signed = Buffer.from(`${parts[0]}.${parts[1]}`);
  if (!crypto.verify('RSA-SHA256', signed, key, Buffer.from(parts[2], 'base64url'))) throw new Error('bad_signature');

  const now = Math.floor(Date.now() / 1000);
  if (!ISSUERS.has(claims.iss)) throw new Error('bad_issuer');
  if (claims.aud !== clientId) throw new Error('bad_audience');
  if (!Number.isFinite(claims.exp) || claims.exp + CLOCK_SKEW_SEC <= now) throw new Error('expired');
  if (!Number.isFinite(claims.iat) || claims.iat - CLOCK_SKEW_SEC > now) throw new Error('issued_in_future');
  if (claims.nonce !== nonce) throw new Error('bad_nonce');
  if (typeof claims.sub !== 'string' || !claims.sub || typeof claims.email !== 'string' || !claims.email) throw new Error('missing_profile');
  if (claims.email_verified !== true) throw new Error('email_not_verified');

  return { sub: claims.sub, email: claims.email.toLowerCase(), name: String(claims.name || ''), emailVerified: true };
}

module.exports = { verifyGoogleIdToken, GOOGLE_CERTS_URL };
