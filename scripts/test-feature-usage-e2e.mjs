// End-to-end: real server.js on a throwaway DB. Checks /api/track hardening (allowlist, size, rate limit, guide CORS)
// and /api/admin/feature-usage (bots + admin's own visits left out, features named right, admin only).
// Usage: node scripts/test-feature-usage-e2e.mjs [scratchDir]
import { spawn } from "node:child_process"; import fs from "node:fs";
const SP = process.argv[2] || (await import("node:os")).tmpdir(); const ROOT = new URL("..", import.meta.url).pathname;
for (const f of ["fu.db", "fu.db-wal", "fu.db-shm"]) { try { fs.unlinkSync(`${SP}/${f}`); } catch {} }
const PORT = 4597, B = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, PORT: String(PORT), APP_BASE_URL: B, TURSO_DATABASE_URL: `file:${SP}/fu.db`, TURSO_AUTH_TOKEN: "", TRUST_PROXY: "true", NODE_ENV: "test", ADMIN_EMAILS: "boss@test.example", STRIPE_SECRET_KEY: "", RESEND_API_KEY: "", MUSHROOM_API_KEY: "stub" };
const srv = spawn("node", ["server.js"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; srv.stdout.on("data", (d) => (log += d)); srv.stderr.on("data", (d) => (log += d));
for (let i = 0; i < 60; i++) { try { await fetch(B + "/api/quota"); break; } catch { await new Promise((r) => setTimeout(r, 250)); } }
const out = []; const check = (n, ok, d = "") => out.push(`${ok ? "PASS" : "FAIL"}  ${n}${d ? "  (" + d + ")" : ""}`);
const ip = (n) => ({ "cf-connecting-ip": `198.51.100.${n}` });
const UA = { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1" };
const tr = (body, h = {}, ct = "application/json") => fetch(B + "/api/track", { method: "POST", headers: { "content-type": ct, ...UA, ...h }, body: typeof body === "string" ? body : JSON.stringify(body) });

// Sign up the admin and a normal user (real register flow)
const reg = async (email, n) => { const r = await fetch(B + "/api/auth/register", { method: "POST", headers: { "content-type": "application/json", origin: B, ...ip(n), ...UA }, body: JSON.stringify({ name: "T", email, password: "Correct-Horse-9-battery" }) }); return (r.headers.get("set-cookie") || "").split(";")[0]; };
const adminCookie = await reg("boss@test.example", 50); const userCookie = await reg("pat@test.example", 51);
check("admin + user registered", adminCookie.includes("=") && userCookie.includes("="));

await tr({ event: "page_view", metadata: { page: "/" } }, ip(1));
await tr({ event: "page_view", metadata: { page: "/upgrade" } }, ip(1));
await tr({ event: "button_click", metadata: { button: "analyze" } }, ip(2));
await tr({ event: "button_click", metadata: { button: "upgrade", plan: "lifetime" } }, ip(2));
await tr({ event: "button_click", metadata: { button: "guide_link", section: "result_lookalike", from: "/", to: "mushrooms" } }, ip(2));
const g = await tr({ event: "guide_view", metadata: { section: "mushrooms", page: "/mushrooms/amanita-muscaria" } }, { ...ip(3), origin: "https://guide.orangutany.com" }, "text/plain");
check("guide post (text/plain, cross-origin) accepted with CORS header", g.status === 200 && g.headers.get("access-control-allow-origin") === "https://guide.orangutany.com");
await tr({ event: "guide_click", metadata: { target: "scan", from: "compare" } }, { ...ip(3), origin: "https://guide.orangutany.com" }, "text/plain");
const opt = await fetch(B + "/api/track", { method: "OPTIONS" });
check("preflight answered for the guide only", opt.status === 204 && opt.headers.get("access-control-allow-origin") === "https://guide.orangutany.com");
const other = await tr({ event: "page_view", metadata: { page: "/about" } }, { ...ip(4), origin: "https://evil.example" });
check("other sites get no CORS header", !other.headers.get("access-control-allow-origin"));
await tr({ event: "drop_table_users", metadata: { x: 1 } }, ip(4));
const big = await tr({ event: "page_view", metadata: { page: "x".repeat(5000) } }, ip(4)).then((r) => r.status, () => "dropped");
check("oversized body (>4KB) refused", big === 400 || big === "dropped", String(big));
await tr({ event: "page_view", metadata: { page: "/learn" } }, { ...ip(5), "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1)" });
// Admin's own visits: signed in, and later signed out from the same IP
await tr({ event: "page_view", metadata: { page: "/" } }, { ...ip(9), cookie: adminCookie });
await tr({ event: "page_view", metadata: { page: "/learn" } }, ip(9));
await tr({ event: "page_view", metadata: { page: "/learn/foraging-safety" } }, { ...ip(6), cookie: userCookie });
await new Promise((r) => setTimeout(r, 400));

const fu = await fetch(B + "/api/admin/feature-usage?days=30", { headers: { cookie: adminCookie, ...UA } }).then((r) => r.json());
const get = (f) => fu.features?.find((x) => x.feature === f);
check("home page counted once (admin's own left out)", get("Home page")?.uses === 1, JSON.stringify(get("Home page")));
check("upgrade page + Pro Lifetime choice in Money group", get("Upgrade page")?.group === "Money" && get("Choose Pro Lifetime")?.uses === 1);
check("scan started counted", get("Scan started (Analyze)")?.uses === 1);
check("result → look-alike link counted", get("Scan result → look-alike page")?.uses === 1);
check("guide species page + guide → free scan click", get("Guide species page")?.uses === 1 && get("Guide → free scan click")?.uses === 1);
check("learn article counted for normal user", get("Learn article")?.uses === 1);
check("Googlebot left out", fu.excludedBots >= 1 && !get("Learn hub"), `bots ${fu.excludedBots}`);
check("admin's sign-up, signed-in AND signed-out visits left out; user's sign-up counted", fu.excludedAdmin === 3 && get("Sign up")?.uses === 1, `admin ${fu.excludedAdmin}, signups ${get("Sign up")?.uses}`);
check("unknown event never stored", !fu.features.some((f) => /drop_table/.test(f.feature)));
check("7-day column filled", get("Home page")?.last7 === 1 && get("Home page")?.prev7 === 0);
const nonAdmin = await fetch(B + "/api/admin/feature-usage", { headers: { cookie: userCookie } });
check("non-admin gets 404", nonAdmin.status === 404);
const anon = await fetch(B + "/api/admin/feature-usage");
check("signed-out gets 404", anon.status === 404);
let codes = []; for (let i = 0; i < 125; i++) codes.push((await tr({ event: "page_view", metadata: { page: "/" } }, ip(77))).status);
check("rate limit: 120 per minute per IP, then 429", codes.slice(0, 120).every((c) => c === 200) && codes.slice(120).every((c) => c === 429), `${codes.filter((c) => c === 200).length} ok`);
srv.kill();
console.log(out.join("\n")); const f = out.filter((l) => l.startsWith("FAIL")).length;
console.log(`${out.length - f}/${out.length} pass`); if (f) { console.log(log.slice(-1500)); process.exit(1); }
