// End-to-end: native Google sign-in against the real server.js, with a test key pair standing in for
// Google's signing keys. Forged, expired, misdirected, replayed and unverified tokens must all fail.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@libsql/client";
import { createIsolatedApp, freePort } from "./lib/isolated-app.mjs";

const out = []; const check = (name, ok, detail = "") => out.push(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  (" + detail + ")" : ""}`);
const iso = createIsolatedApp(); process.on("exit", () => iso.cleanup());
const CLIENT = "test-web-client.apps.googleusercontent.com";
const real = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const attacker = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const certs = path.join(iso.dir, "certs.json");
fs.writeFileSync(certs, JSON.stringify({ keys: [{ ...real.publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" }] }));

const env = { GOOGLE_CLIENT_ID: CLIENT, GOOGLE_CLIENT_SECRET: "test-only", GOOGLE_REDIRECT_URI: "http://127.0.0.1/cb", TEST_GOOGLE_CERTS_FILE: certs, TRUST_PROXY: "true", AUTH_RATE_LIMIT_ENABLED: "false" };
const srv = await iso.start(env, await freePort());
let ipN = 1; const post = (p, body, headers = {}) => fetch(`${srv.base}${p}`, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": `198.51.100.${ipN++ % 250}`, ...headers }, body: JSON.stringify(body ?? {}) });
const start = async () => (await post("/api/auth/google/native/start")).json();
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const now = () => Math.floor(Date.now() / 1000);
const token = (claims, { key = real.privateKey, header = {} } = {}) => {
  const h = { alg: "RS256", kid: "k1", typ: "JWT", ...header };
  const body = `${b64(h)}.${b64({ iss: "https://accounts.google.com", aud: CLIENT, azp: "android-client", sub: "g-1", email: "Person@Example.test", email_verified: true, name: "Test Person", iat: now(), exp: now() + 3600, ...claims })}`;
  return `${body}.${crypto.sign("RSA-SHA256", Buffer.from(body), key).toString("base64url")}`;
};
const finish = async (idToken, nonce, headers) => { const r = await post("/api/auth/google/native", { idToken, nonce }, headers); return { s: r.status, j: await r.json().catch(() => ({})), cookie: (r.headers.get("set-cookie") || "").split(";")[0] }; };
const db = createClient({ url: iso.dbUrl });
const count = (sql, ...args) => db.execute({ sql, args }).then((r) => Number(r.rows[0].n));

{ const s = await start(); check("start gives the web client ID and a fresh nonce", s.clientId === CLIENT && s.nonce?.length >= 16 && s.nonce !== (await start()).nonce); }

const bad = {
  "signed with another key": (n) => token({ nonce: n }, { key: attacker.privateKey }),
  "unknown key id": (n) => token({ nonce: n }, { key: attacker.privateKey, header: { kid: "nope" } }),
  "alg none, no signature": (n) => `${b64({ alg: "none", kid: "k1" })}.${token({ nonce: n }).split(".")[1]}.`,
  "alg HS256": (n) => token({ nonce: n }, { header: { alg: "HS256" } }),
  "changed after signing": (n) => { const [h, , s] = token({ nonce: n }).split("."); return `${h}.${b64({ iss: "https://accounts.google.com", aud: CLIENT, sub: "g-1", email: "victim@example.test", email_verified: true, nonce: n, iat: now(), exp: now() + 3600 })}.${s}`; },
  "meant for another app": (n) => token({ nonce: n, aud: "someone-else.apps.googleusercontent.com" }),
  "wrong issuer": (n) => token({ nonce: n, iss: "https://accounts.example.test" }),
  "expired": (n) => token({ nonce: n, iat: now() - 7200, exp: now() - 3600 }),
  "no expiry": (n) => token({ nonce: n, exp: undefined }),
  "issued in the future": (n) => token({ nonce: n, iat: now() + 3600, exp: now() + 7200 }),
  "email not verified": (n) => token({ nonce: n, email_verified: false }),
  "email_verified as text": (n) => token({ nonce: n, email_verified: "true" }),
  "no email": (n) => token({ nonce: n, email: undefined }),
  "nonce from another request": () => token({ nonce: "other" }),
  "no nonce in token": () => token({}),
  "not a token": () => "abc",
  "empty": () => "",
  "missing": () => undefined
};
for (const [name, make] of Object.entries(bad)) { const { nonce } = await start(); const r = await finish(make(nonce), nonce); check(`refused: ${name}`, r.s === 401 && !r.cookie && !r.j.user, `${r.s}`); }
{ const r = await finish(token({ nonce: "made-up" }), "made-up"); check("refused: nonce we never issued", r.s === 401 && !r.cookie); }
{ const r = await finish(token({}), undefined); check("refused: no nonce sent", r.s === 401); }
{ const { nonce } = await start(); const r = await finish(token({ nonce }), nonce, { origin: "https://evil.example" }); check("refused: request from another website", r.s === 403 && !r.cookie, `${r.s}`); }
{ const { nonce } = await start(); const r = await fetch(`${srv.base}/api/auth/google/callback?state=native:${nonce}&code=x`, { redirect: "manual" }); check("a native nonce cannot be used as a website sign-in state", /google_auth_invalid/.test(r.headers.get("location") || "")); }
check("no account was created by any refused token", (await count("SELECT COUNT(*) n FROM users")) === 0);

let firstId;
{ const { nonce } = await start(); const t = token({ nonce }); const r = await finish(t, nonce); firstId = r.j.user?.id;
  check("valid token: signed in, new account, email lower-cased", r.s === 200 && r.cookie.includes("=") && r.j.user.email === "person@example.test", `${r.s}`);
  check("response has no password or Google identity fields", !/password|google_sub|googleSub/i.test(JSON.stringify(r.j)));
  const me = await fetch(`${srv.base}/api/auth/me`, { headers: { cookie: r.cookie } }).then((x) => x.json()); check("the session works", me.user?.id === firstId);
  const again = await finish(t, nonce); check("refused: same token used twice", again.s === 401 && !again.cookie); }
{ const { nonce } = await start(); const r = await finish(token({ nonce, email: "renamed@example.test" }), nonce); check("same Google account later: same Orangutany account", r.s === 200 && r.j.user.id === firstId); }
{ const reg = await post("/api/auth/register", { email: "existing@example.test", password: "Test-passw0rd-only", name: "Existing" }).then((r) => r.json());
  const { nonce } = await start(); const r = await finish(token({ nonce, sub: "g-2", email: "existing@example.test" }), nonce);
  check("existing email account is linked, not duplicated", r.s === 200 && r.j.user.id === reg.user.id && (await count("SELECT COUNT(*) n FROM users WHERE email = ?", "existing@example.test")) === 1); }
{ await new Promise((r) => setTimeout(r, 300)); check("sign-ins recorded in the audit log as google_native", (await count("SELECT COUNT(*) n FROM audit_log WHERE details LIKE '%google_native%'").catch(() => -1)) === 3); }
{ const r = await fetch(`${srv.base}/api/auth/google`, { redirect: "manual" }); check("website Google sign-in still starts as before", r.status === 302 && (r.headers.get("location") || "").startsWith("https://accounts.google.com/o/oauth2/v2/auth")); }
db.close(); await srv.stop();
const certFetches = iso.entries().filter((e) => e.type === "stubbed" && e.host === "www.googleapis.com").length;
check("signing keys are cached (unknown key ids cannot make us hammer Google)", certFetches === 1, `${certFetches} fetch`);
check("log has reason codes only, never a token or email", /refused reason=bad_signature/.test(srv.log) && !/eyJ|example\.test/i.test(srv.log));

{ const off = await iso.start({ TEST_GOOGLE_CERTS_FILE: certs }, await freePort()); const a = await fetch(`${off.base}/api/auth/google/native/start`, { method: "POST" }); await off.stop(); check("not configured: clear 503", a.status === 503); }
{ const down = await iso.start({ ...env, TEST_GOOGLE_CERTS_FILE: path.join(iso.dir, "missing.json") }, await freePort());
  const { nonce } = await fetch(`${down.base}/api/auth/google/native/start`, { method: "POST" }).then((r) => r.json());
  const r = await fetch(`${down.base}/api/auth/google/native`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idToken: token({ nonce }), nonce }) }); await down.stop();
  check("Google's keys unavailable: refused, never let in", r.status === 401 && !r.headers.get("set-cookie") && /reason=keys_unavailable/.test(down.log), `${r.status}`); }
iso.checkIsolation(check);
console.log(out.join("\n")); const f = out.filter((x) => x.startsWith("FAIL")).length; console.log(`\n${out.length - f}/${out.length} PASS`); process.exit(f ? 1 : 0);
