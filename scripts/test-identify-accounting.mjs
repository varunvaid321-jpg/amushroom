// End-to-end: real server.js + a fake identification provider, on a disposable database.
// Checks that unusable provider replies are failures (scan given back, logged as unconfirmed calls),
// that a genuine no-match keeps the scan counted, and that signed-in quota and multi-photo calls
// are counted correctly. No real provider, no production data, no live secrets.
import http from "node:http";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";

const ROOT = process.argv[2] || new URL("..", import.meta.url).pathname;
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "amushroom-accounting-"));
const DB = path.join(DIR, "test.db");
const STUB_PORT = 4600 + Math.floor(Math.random() * 300);
const APP_PORT = STUB_PORT + 400;

const good = (p = 0.9) => ({ result: { classification: { suggestions: [{ name: "Amanita muscaria", probability: p, details: { common_names: ["Fly agaric"] } }, { name: "Amanita pantherina", probability: p - 0.02, details: { common_names: ["Panther cap"] } }] } } });
const REPLIES = {
  emptybody: "",
  whitespace: "   ",
  nullbody: "null",
  errorobj: JSON.stringify({ error: "quota" }),
  nonarray: JSON.stringify({ result: { classification: { suggestions: { name: "x" } } } }),
  nullentry: JSON.stringify({ result: { classification: { suggestions: [null] } } }),
  noname: JSON.stringify({ result: { classification: { suggestions: [{ probability: 0.9 }] } } }),
  badscore: JSON.stringify({ result: { classification: { suggestions: [{ name: "Amanita muscaria", probability: "high" }] } } }),
  baddetails: JSON.stringify({ result: { classification: { suggestions: [{ name: "Amanita muscaria", probability: 0.9, details: "oops" }] } } }),
  nomatch: JSON.stringify({ result: { classification: { suggestions: [] } } }),
  ok: JSON.stringify(good()),
};
let mode = "ok"; let perPhotoSeen = 0;
const stub = http.createServer((req, res) => { let b = ""; req.on("data", c => b += c); req.on("end", () => {
  let images = 0; try { images = JSON.parse(b).images.length; } catch {}
  if (mode === "mixfail") {
    if (images >= 2) { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(good(0.4))); return; }
    perPhotoSeen += 1;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(perPhotoSeen % 2 === 1 ? JSON.stringify(good(0.9)) : JSON.stringify({ error: "x" }));
    return;
  }
  res.writeHead(200, { "content-type": "application/json" }); res.end(REPLIES[mode]);
}); });
await new Promise(r => stub.listen(STUB_PORT, r));

// Clean environment: nothing inherited from the shell (no live keys, database URLs or tokens).
const env = { PATH: process.env.PATH, HOME: DIR, PORT: String(APP_PORT), NODE_ENV: "test",
  MUSHROOM_API_URL: `http://127.0.0.1:${STUB_PORT}/id`, MUSHROOM_API_KEY: "TESTKEY",
  TURSO_DATABASE_URL: `file:${DB}`, TURSO_AUTH_TOKEN: "", TRUST_PROXY: "true", ANON_DAILY_CAP: "500",
  ANON_IDENTIFY_PER_MINUTE: "100", AUTH_RATE_LIMIT_ENABLED: "false", IDENTIFY_RATE_LIMIT_ENABLED: "false" };
const srv = spawn("node", ["server.js"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
let log = ""; srv.stdout.on("data", d => log += d); srv.stderr.on("data", d => log += d);
const base = `http://127.0.0.1:${APP_PORT}`;
for (let i = 0; i < 80; i++) { try { await fetch(`${base}/api/quota`); break; } catch { await new Promise(r => setTimeout(r, 250)); } }

const db = createClient({ url: `file:${DB}` });
const ledger = async (tier) => { await new Promise(r => setTimeout(r, 400)); const r = await db.execute({ sql: "SELECT COALESCE(SUM(calls),0) c, COALESCE(SUM(unconfirmed_calls),0) u, COALESCE(SUM(scans),0) s FROM kindwise_usage WHERE tier = ?", args: [tier] }); const x = r.rows[0]; return { calls: Number(x.c), unconfirmed: Number(x.u), scans: Number(x.s) }; };
const img = Buffer.alloc(2048, 7).toString("base64");
const body = (n = 1) => JSON.stringify({ images: Array(n).fill(img), photoRoles: ["top", "gills"].slice(0, n), imageMeta: Array(n).fill({ filename: "a.jpg", mimeType: "image/jpeg", size: 2048 }) });
let ipN = 10; const nextIp = () => `198.51.100.${ipN++}`;
const anonScan = (ip) => fetch(`${base}/api/identify`, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": ip }, body: body() }).then(async r => ({ s: r.status, t: await r.text() }));
const anonUsed = (ip) => fetch(`${base}/api/quota`, { headers: { "cf-connecting-ip": ip } }).then(x => x.json()).then(j => j.used);
const out = []; const check = (name, ok, detail = "") => out.push(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  (" + detail + ")" : ""}`);

// Anonymous: every unusable 200 reply is a provider failure.
for (const m of ["emptybody", "whitespace", "nullbody", "errorobj", "nonarray", "nullentry", "noname", "badscore", "baddetails"]) {
  mode = m; const ip = nextIp(); const before = await ledger("anonymous"); const u0 = await anonUsed(ip);
  const r = await anonScan(ip); const u1 = await anonUsed(ip); const after = await ledger("anonymous");
  check(`${m}: plain retry message, not a no-match`, r.s === 502 && /not available right now/i.test(r.t), `${r.s} ${r.t.slice(0, 70)}`);
  check(`${m}: free scan given back`, u1 === u0, `used ${u0}->${u1}`);
  check(`${m}: logged once as an unconfirmed call, not a confirmed call`, after.unconfirmed === before.unconfirmed + 1 && after.calls === before.calls, JSON.stringify({ before, after }));
}
mode = "nomatch"; { const ip = nextIp(); const b = await ledger("anonymous"); const u0 = await anonUsed(ip); const r = await anonScan(ip); const u1 = await anonUsed(ip); const a = await ledger("anonymous");
  check("genuine no-match (empty list): 'No match found', scan stays counted, one confirmed call", r.s === 502 && /No match found/.test(r.t) && u1 === u0 + 1 && a.calls === b.calls + 1 && a.unconfirmed === b.unconfirmed, `used ${u0}->${u1} ${JSON.stringify({ b, a })}`); }
mode = "ok"; { const ip = nextIp(); const b = await ledger("anonymous"); const u0 = await anonUsed(ip); const r = await anonScan(ip); const u1 = await anonUsed(ip); const a = await ledger("anonymous");
  check("valid reply: 200, scan counted, one confirmed call", r.s === 200 && u1 === u0 + 1 && a.calls === b.calls + 1, `${r.s} used ${u0}->${u1}`); }

// Signed-in (free tier): register a disposable test account on the test database.
const reg = await fetch(`${base}/api/auth/register`, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": nextIp() }, body: JSON.stringify({ email: `accounting-${Date.now()}@example.test`, password: "Test-passw0rd-only", name: "Test" }) });
const cookie = (reg.headers.get("set-cookie") || "").split(";")[0];
check("test account registered on the disposable database", reg.ok && cookie.includes("="), `${reg.status}`);
const userScan = (n = 1) => fetch(`${base}/api/identify`, { method: "POST", headers: { "content-type": "application/json", cookie, "cf-connecting-ip": "198.51.100.200" }, body: body(n) }).then(async r => ({ s: r.status, j: await r.json().catch(() => ({})) }));
const userUsed = () => fetch(`${base}/api/quota`, { headers: { cookie } }).then(x => x.json()).then(j => j.used);
mode = "ok"; { const b = await ledger("free"); const u0 = await userUsed(); const r = await userScan(); const u1 = await userUsed(); const a = await ledger("free");
  check("signed-in valid scan: scan counted once, one confirmed call, one scan in ledger", r.s === 200 && u1 === u0 + 1 && a.calls === b.calls + 1 && a.scans === b.scans + 1, `used ${u0}->${u1} ${JSON.stringify({ b, a })}`); }
mode = "errorobj"; { const b = await ledger("free"); const u0 = await userUsed(); const r = await userScan(); const u1 = await userUsed(); const a = await ledger("free");
  check("signed-in unusable reply: 502, scan given back, one unconfirmed call, no scan in ledger", r.s === 502 && u1 === u0 && a.unconfirmed === b.unconfirmed + 1 && a.calls === b.calls && a.scans === b.scans, `used ${u0}->${u1} ${JSON.stringify({ b, a })}`); }
mode = "mixfail"; perPhotoSeen = 0; { const b = await ledger("free"); const before = await userUsed(); const r = await userScan(2); const after = await userUsed(); const a = await ledger("free");
  check("multi-photo check with one failed photo: scan succeeds, all 3 calls counted (2 confirmed + 1 unconfirmed)", r.s === 200 && a.calls === b.calls + 2 && a.unconfirmed === b.unconfirmed + 1 && after === before + 1 && perPhotoSeen === 2, `${r.s} used ${before}->${after} perPhoto=${perPhotoSeen} ${JSON.stringify({ b, a })}`);
  check("multi-photo check with one failed photo: no consistency result shown", r.j && r.j.consistencyCheck === null, JSON.stringify(r.j?.consistencyCheck)); }

check("server log never contains the API key", !/TESTKEY/.test(log));
check("log reasons come from the closed set", log.split("\n").filter(l => l.includes("[identify] failed")).every(l => /reason=(unreachable|bad_status|unreadable|bad_json|empty|bad_shape|unexpected)( status=\d{3})?$/.test(l.trim())));
srv.kill(); stub.close(); db.close();
fs.rmSync(DIR, { recursive: true, force: true });
console.log(out.join("\n")); const f = out.filter(x => x.startsWith("FAIL")).length; console.log(`\n${out.length - f}/${out.length} PASS`); process.exit(f ? 1 : 0);
