// A page left open over midnight in Toronto, with a fixed clock. Usage: node scripts/test-admin-midnight.mjs [base=http://localhost:3107] [engine]
import { execFileSync } from "node:child_process";
import { chromium, webkit, firefox } from "playwright";
const [BASE = "http://localhost:3107", only] = process.argv.slice(2);
const FX = JSON.parse(execFileSync("node", ["scripts/admin-fixture.js"], { maxBuffer: 5e7, stdio: ["ignore", "pipe", "ignore"] }));
const plus = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const TODAY = FX[7].today, TOMORROW = plus(TODAY, 1), MIDNIGHT = Date.parse(TOMORROW + "T05:00:00Z"); // winter time
let pass = 0; const fails = [];
async function run(name, eng) {
  const b = await eng.launch(), ok = (n, c) => { if (c) pass++; else fails.push(`${name}: ${n}`); };
  const open = async (start) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 900 }, timezoneId: "Asia/Tokyo" }), s = { asked: [], mode: "ok", slow: 0, serverDay: null };
    await ctx.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.abort());
    const p = await ctx.newPage(); await p.clock.install({ time: start });
    await ctx.route("**/api/**", async (r) => { const u = new URL(r.request().url());
      if (u.pathname.endsWith("/auth/me")) return r.fulfill({ json: { user: { id: 3, email: "admin@example.com", name: "Admin", tier: "pro_lifetime" }, isAdmin: true } });
      if (u.pathname.endsWith("/admin/audience")) {
        const d = u.searchParams.get("days"), at = await p.evaluate(() => Date.now()), late = (s.serverDay ?? (at >= MIDNIGHT ? TOMORROW : TODAY)) === TOMORROW; s.asked.push(d);
        if (s.slow) await new Promise((z) => setTimeout(z, s.slow));
        if (s.mode === "fail") return r.fulfill({ status: 500, json: {} });
        const f = FX[d]; return r.fulfill({ json: late ? { ...f, today: TOMORROW, days: f.days.map((x) => ({ ...x, day: plus(x.day, 1) })), people: { ...f.people, now: 777 } } : f });
      }
      if (u.pathname.endsWith("/user-scan-stats")) return r.fulfill({ json: { users: [] } });
      if (u.pathname.endsWith("/scan-credits")) return r.fulfill({ json: { anonDailyCap: 50, tiers: [] } });
      return r.fulfill({ json: { feedback: [], subscribers: [], activeSubscribers: 0, flags: [], unresolvedCount: 0, ok: true, dbReady: true, uptime: 9 } }); });
    await p.goto(BASE + "/admin"); for (let i = 0; i < 60 && !(await p.locator("[data-headline]").count()); i++) { await p.clock.runFor(50); await p.waitForTimeout(150); }
    const head = async () => (await p.locator("[data-headline]").textContent({ timeout: 3000 }).catch(() => "GONE")) || "", go = async (ms) => { await p.clock.runFor(ms); await p.waitForTimeout(250); };
    const hide = (v) => p.evaluate((h) => { Object.defineProperty(document, "hidden", { configurable: true, get: () => h }); document.dispatchEvent(new Event("visibilitychange")); }, v);
    return { p, s, head, go, hide, close: () => ctx.close() };
  };
  { // Week, open at 23:59
    const t = await open(MIDNIGHT - 60000), n = t.s.asked.length; await t.go(40000); ok("quiet before midnight", t.s.asked.length === n && !(await t.head()).startsWith("777"));
    t.s.slow = 900; await t.p.evaluate(() => { window.gone = 0; new MutationObserver(() => { if (!document.querySelector("[data-headline]")) window.gone++; }).observe(document.body, { childList: true, subtree: true }); });
    await t.go(36000); await t.p.waitForTimeout(1100); ok("rolls over after midnight: " + (await t.head()), (await t.head()).startsWith("777")); ok("asked once: " + t.s.asked.slice(n), t.s.asked.length === n + 1); ok("no flicker", (await t.p.evaluate(() => window.gone)) === 0);
    ok("the finished day is in the trend", (await t.p.locator("[data-panel=trend]").innerText()).includes(`through ${new Date(TODAY + "T12:00:00Z").toLocaleDateString("en-CA", { timeZone: "UTC", month: "short", day: "numeric" })}`));
    await t.go(3600000); ok("then stays quiet for an hour", t.s.asked.length === n + 1); await t.close();
  }
  { // Month chosen, connection down at midnight
    const t = await open(MIDNIGHT - 60000); await t.p.getByRole("group", { name: "Period" }).getByRole("button", { name: "Month" }).click(); await t.go(500); const was = await t.head(); t.s.mode = "fail"; const n = t.s.asked.length;
    await t.go(90000); ok("a failed try keeps the numbers", (await t.head()) === was && !/did not load/.test(await t.p.innerText("body")));
    for (let i = 0; i < 12; i++) await t.go(300000); const tries = t.s.asked.length - n; ok(`waits longer after each failure: ${tries} tries in an hour`, tries >= 3 && tries <= 8); ok("keeps the chosen period", t.s.asked.slice(n).every((d) => d === "30"));
    t.s.mode = "ok"; for (let i = 0; i < 7; i++) await t.go(300000); ok("comes back by itself", (await t.head()).startsWith("777")); await t.close();
  }
  { // Hidden over midnight, then opened again; and a computer whose clock is a day ahead
    const t = await open(MIDNIGHT - 60000), n = t.s.asked.length; await t.hide(true); await t.go(600000); ok("a hidden page asks for nothing", t.s.asked.length === n); await t.hide(false); await t.go(50); ok("coming back shows the new day", (await t.head()).startsWith("777") && t.s.asked.length === n + 1);
    for (let i = 0; i < 5; i++) { await t.hide(true); await t.hide(false); await t.go(1000); } ok("switching back and forth does not ask again", t.s.asked.length === n + 1); await t.go(400000); await t.hide(false); await t.go(50); ok("coming back after five minutes refreshes", t.s.asked.length === n + 2); await t.close();
    const w = await open(MIDNIGHT + 60000); w.s.serverDay = TODAY; await w.p.getByRole("group", { name: "Period" }).getByRole("button", { name: "Week" }).click(); await w.go(500); const m = w.s.asked.length; for (let i = 0; i < 12; i++) await w.go(300000); ok(`a wrong clock does not hammer: ${w.s.asked.length - m} in an hour`, w.s.asked.length - m <= 8); await w.close();
  }
  await b.close();
}
await Promise.all(Object.entries({ webkit, chromium, firefox }).filter(([n]) => !only || n === only).map(([n, e]) => run(n, e)));
console.log(fails.join("\n")); console.log(`${pass} passed, ${fails.length} failed`); process.exit(fails.length ? 1 : 0);
