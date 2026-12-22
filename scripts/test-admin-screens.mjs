// Admin screens at phone + desktop widths in 3 engines, with FAKE admin data (no real users).
// Usage: node scripts/test-admin-screens.mjs [base=https://orangutany.com]
import { execFileSync } from "node:child_process";
import { chromium, webkit, firefox } from "playwright";
const BASE = process.argv[2] || "https://orangutany.com";
const D = (i = 0) => new Date(Date.now() - i * 36e5).toISOString();
const LONG = "maximiliana.alexandrinova.konstantinopoulou@example-very-long-domain.com";
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const n = (k, f) => Array.from({ length: k }, (_, i) => f(i));
const REPORT = JSON.parse(execFileSync("node", ["scripts/admin-fixture.js"], { maxBuffer: 5e7, stdio: ["ignore", "pipe", "ignore"] }));
const FAKE = {
  audience: REPORT[7],
  "user-scan-stats": { users: n(14, (i) => ({ id: i, email: i ? `user${i}@example.com` : LONG, name: i ? "Sam" : "Maximiliana-Alexandrinova Konstantinopoulou", tier: i % 5 ? "free" : "pro", totalScans: i * 3, lastScanAt: D(i), signedUpAt: D(i * 30), country: "CA" })) },
  events: { events: n(40, (i) => ({ id: i, event: i % 3 ? "page_view" : "scan_completed", user_id: null, user_name: null, user_email: i % 7 ? null : LONG, metadata: JSON.stringify({ path: "/learn/foraging-safety-and-a-very-long-path-name" }), ip: "203.0.113." + i, country: "CA", city: "Toronto", user_agent: UA, created_at: D(i) })) },
  visitors: { summary: { totalHits: 120, botHits: 40, browserHits: 70, unknownHits: 10, uniqueIPs: 26 }, visitors: n(26, (i) => ({ ip: "203.0.113." + i, userAgent: UA, country: "CA", city: "Mississauga", hits: 30 - i, scans: i % 4, firstSeen: D(i * 20), lastSeen: D(i), type: i % 3 ? "browser" : "bot" })) },
  "page-views-by-day": { data: n(90, (i) => ({ day: D(i * 24).slice(0, 10), count: (i * 7) % 23 })) },
  feedback: { feedback: n(3, (i) => ({ id: i, user_id: null, email: LONG, name: null, message: "The scan result page could show the cap underside photo bigger please. ".repeat(i + 1), also_email: 1, ip: "203.0.113.9", created_at: D(i), user_email: null, user_name: null })) },
  geo: { data: [["CA", "Toronto", 30], ["GB", "London", 8], ["US", "San Francisco", 6], ["CN", "Unknown", 23], ["DE", "Berlin", 1]].map(([country, city, count]) => ({ country, city, count })) },
  "scan-log": { scans: n(30, (i) => ({ id: i, userId: null, userName: null, userEmail: i % 5 ? null : LONG, isAnonymous: !!(i % 5), species: "Laetiporus sulphureus", confidence: 91 - i, imageCount: 2, uploadId: "00000000-0000-4000-8000-" + String(i).padStart(12, "0"), quotaExceeded: i === 3, country: "CA", city: "Ottawa", createdAt: D(i) })) },
  "scan-credits": { anonDailyCap: 50, tiers: [{ tier: "anon", callsToday: 13, scansToday: 12, callsMonth: 140, scansMonth: 131 }, { tier: "free", callsToday: 5, scansToday: 5, callsMonth: 40, scansMonth: 40 }] },
  newsletter: { subscribers: n(3, (i) => ({ id: i, email: i ? `n${i}@example.com` : LONG, subscribed_at: D(i * 24) })), activeSubscribers: 3 },
  bots: { days: 30, total: 200, botEvents: 0, kinds: [] },
  "abuse-flags": { flags: [], unresolvedCount: 0 },
  "feature-usage": { days: 30, excludedBots: 40, excludedAdmin: 12, features: [["App", "Home page", 80, 30], ["App", "Scan started (Analyze)", 25, 14], ["App", "Scan result → look-alike page with a much longer feature name to test wrapping", 6, 4], ["Guide", "Guide species page", 300, 120], ["Guide", "Guide → free scan click", 9, 8], ["Money", "Upgrade page", 11, 9], ["Money", "Choose Pro Lifetime", 2, 2], ["Account", "Sign up", 3, 3]].map(([group, feature, uses, people]) => ({ group, feature, uses, people, last7: Math.round(uses / 3), prev7: Math.round(uses / 4) })) },
  "scan-gallery": { scans: n(12, (i) => ({ id: "g" + i, userName: null, userEmail: null, primaryMatch: "Amanita muscaria", primaryConfidence: 88, imageCount: 1, thumbnail: "/images/logo.png", country: null, city: null, createdAt: D(i) })) },
};
const fails = []; let total = 0;
for (const [ename, eng] of Object.entries({ chromium, webkit, firefox })) {
  const b = await eng.launch();
  for (const w of [390, 1280]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 } });
    await ctx.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.abort());
    await ctx.route("**/api/stripe/**", (r) => r.abort());
    await ctx.route("**/api/auth/me", (r) => r.fulfill({ json: { user: { id: 3, email: "admin@example.com", name: "Admin", tier: "pro_lifetime" }, isAdmin: true } }));
    await ctx.route("**/api/admin/**", (r) => { const k = new URL(r.request().url()).pathname.split("/api/admin/")[1]; if (r.request().method() !== "GET") return r.abort(); return FAKE[k] ? r.fulfill({ json: FAKE[k] }) : r.fulfill({ json: {} }); });
    await ctx.route("**/api/track**", (r) => r.fulfill({ json: {} }));
    for (const path of ["/admin", "/admin/scans"]) {
      total++; const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message.slice(0, 90)));
      try {
        await p.goto(BASE + path, { waitUntil: "load", timeout: 45000 }); await p.waitForTimeout(2500);
        const r = await p.evaluate(() => {
          const W = innerWidth;
          const off = [...document.querySelectorAll("button,a,h1,h2,h3,td,th,span,p")].filter((e) => { const x = e.getBoundingClientRect(); if (!(e.offsetParent && x.width > 0 && (x.right > W + 1 || x.left < -1))) return false; for (let a = e.parentElement; a; a = a.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(a).overflowX)) return false; return true; }).map((e) => e.tagName + ":" + e.textContent.trim().slice(0, 25)).slice(0, 4);
          const W2 = innerWidth; const ticks = [...document.querySelectorAll("svg text")].map((t) => t.getBoundingClientRect()).filter((r) => r.width > 0);
          let tickOverlap = 0; for (let i = 0; i < ticks.length; i++) for (let j = i + 1; j < ticks.length; j++) { const a = ticks[i], c = ticks[j]; if (Math.abs(a.top - c.top) < 2 && Math.min(a.right, c.right) - Math.max(a.left, c.left) > -2) tickOverlap++; }
          const clipped = [...document.querySelectorAll("svg")].flatMap((sv) => { const b = sv.getBoundingClientRect(); return [...sv.querySelectorAll("text")].filter((t) => { const r = t.getBoundingClientRect(); return r.width > 0 && (r.right > b.right + 1 || r.left < b.left - 1); }); }).length;
          const t = document.body.innerText; return { ovf: document.documentElement.scrollWidth - W, off, tickOverlap, clipped, h: !!document.querySelector("h1,h2"), broke: /Something went wrong/.test(t), dash: location.pathname === "/admin" ? /Scan Credits/i.test(t) && /real (person|people) visited/i.test(t) && /Registered Users/i.test(t) : /Laetiporus|Amanita/.test(t) };
        });
        const bad = [];
        if (r.ovf > 1) bad.push("sideways scroll " + r.ovf + "px"); if (r.off.length) bad.push("off-screen: " + r.off.join(" | "));
        if (r.tickOverlap) bad.push(`${r.tickOverlap} chart labels overlap or touch`); if (r.clipped) bad.push(`${r.clipped} chart labels cut off`); if (errs.length) bad.push("page error: " + errs[0]); if (!r.h) bad.push("no heading"); if (r.broke) bad.push("shows Something went wrong"); if (!r.dash) bad.push("dashboard content missing");
        if (bad.length) fails.push(`${ename} ${w} ${path}: ${bad.join("; ")}`);
        if (ename === "webkit" && process.argv[3]) await p.screenshot({ path: `${process.argv[3]}/admin-${w}${path.replace(/\//g, "_")}.png`, fullPage: true });
      } catch (e) { fails.push(`${ename} ${w} ${path}: load failed ${e.message.slice(0, 60)}`); }
      await p.close();
    }
    await ctx.close();
  }
  await b.close();
}
console.log(fails.join("\n")); console.log(`${total - fails.length}/${total} pass`); process.exit(fails.length ? 1 : 0);
