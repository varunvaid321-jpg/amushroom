// The visitor report in real browsers, made-up data only. Usage: node scripts/test-admin-audience.mjs [screenshot dir] [base=http://localhost:3107] [engine]
import { execFileSync } from "node:child_process";
import { chromium, webkit, firefox } from "playwright";
const [out, BASE = "http://localhost:3107", only] = process.argv.slice(2);
const FX = JSON.parse(execFileSync("node", ["scripts/admin-fixture.js"], { maxBuffer: 5e7, stdio: ["ignore", "pipe", "ignore"] }));
let pass = 0; const fails = [];
async function run(name, eng) {
  await Promise.all([320, 390, 768, 1280].map(async (w) => {
    const b = await eng.launch(); // one browser per width: Firefox loses pointer events when pages share a window manager
    const bad = [], ok = (n, c) => { if (c) pass++; else bad.push(n); };
    const ctx = await b.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1.5, timezoneId: "Asia/Tokyo", hasTouch: w < 768 });
    let mode = "ok";
    await ctx.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.abort());
    await ctx.route("**/api/**", (r) => { const u = new URL(r.request().url());
      if (u.pathname.endsWith("/auth/me")) return r.fulfill({ json: { user: { id: 3, email: "admin@example.com", name: "Admin", tier: "pro_lifetime" }, isAdmin: true } });
      if (u.pathname.endsWith("/admin/audience")) return mode === "fail" ? r.fulfill({ status: 500, json: {} }) : r.fulfill({ json: mode === "empty" ? FX.empty : mode === "partial" ? FX.partial : FX[u.searchParams.get("days")] });
      if (u.pathname.endsWith("/user-scan-stats")) return r.fulfill({ json: { users: [{ id: 1, email: "sam@example.com", name: "Sam", tier: "free", totalScans: 2, lastScanAt: null, signedUpAt: "2026-08-12T00:00:00Z", country: "US" }] } });
      if (u.pathname.endsWith("/scan-credits")) return r.fulfill({ json: { anonDailyCap: 50, tiers: [{ tier: "anonymous", callsToday: 1, scansToday: 1, callsMonth: 1, scansMonth: 1 }] } });
      return r.fulfill({ json: { feedback: [], subscribers: [], activeSubscribers: 0, flags: [], unresolvedCount: 0, ok: true, dbReady: true, uptime: 99999 } }); });
    const p = await ctx.newPage(); p.on("pageerror", (e) => bad.push("error " + e.message.slice(0, 90)));
    const look = () => p.evaluate(() => {
      const box = (e) => e.getBoundingClientRect(), vis = (e) => box(e).width > 0;
      const hit = (a, z) => a.left < z.right - 1 && z.left < a.right - 1 && a.top < z.bottom - 3 && z.top < a.bottom - 3;
      const svgBad = [...document.querySelectorAll("svg[data-chart]")].flatMap((s) => { const t = [...s.querySelectorAll("text")].filter(vis), b = box(s); return [...t.filter((x) => box(x).left < b.left - 1 || box(x).right > b.right + 1).map((x) => "cut " + x.textContent), ...t.flatMap((x, i) => t.slice(i + 1).filter((y) => hit(box(x), box(y))).map((y) => `${x.textContent}/${y.textContent}`))]; });
      return { over: document.documentElement.scrollWidth - innerWidth, svgBad: svgBad.slice(0, 3), order: [...document.querySelectorAll("[data-panel]")].map((e) => e.dataset.panel).join(), head: document.querySelector("[data-headline]")?.textContent, spots: document.querySelectorAll("[data-spot]").length, visits: document.querySelectorAll("[data-visit]").length, text: document.body.innerText, small: [...document.querySelectorAll("main button")].filter((x) => vis(x) && box(x).height < 32 && x.getAttribute("aria-pressed") !== null).length };
    });
    await p.goto(BASE + "/admin"); await p.waitForSelector("[data-headline]", { timeout: 20000 }).catch(async () => { throw new Error(`${name} ${w} no report: ${(await p.innerText("body")).slice(0, 200)} ${bad}`); }); await p.waitForTimeout(500);
    for (const [label, d] of [["Week", 7], ["Today", 1], ["Month", 30], ["Year", 365]]) {
      await p.getByRole("group", { name: "Period" }).getByRole("button", { name: label }).click(); await p.waitForTimeout(400);
      const r = await look(), f = FX[d];
      ok(`${label} headline ${r.head}`, r.head?.startsWith(`${f.people.now} pe`)); ok(`${label} sideways ${r.over}`, r.over <= 0); ok(`${label} chart text ${r.svgBad}`, !r.svgBad.length);
      ok(`${label} order ${r.order}`, r.order === "trend,map,countries,sources,touched,scans,visits,bots");
      ok(`${label} spots ${r.spots}`, r.spots === f.places.filter((x) => x.lat !== null).length); ok(`${label} small buttons ${r.small}`, !r.small);
      ok(`${label} bots only at the end`, !/Gallatin|Meta/.test(r.text.split("Bots:")[0])); ok(`${label} visits`, r.visits === Math.min(8, f.visits.length));
      { const t = d === 1 ? FX[7] : f, bars = await p.locator("svg[data-chart=people]").getAttribute("aria-label"), note = await p.locator("[data-panel=trend]").innerText(), last = t.days.at(-1).day, shown = new Date(last + "T12:00:00Z").toLocaleDateString("en-CA", { timeZone: "UTC", month: "short", day: "numeric" });
        if (d !== 365) { ok(`${label} trend has only finished days`, last < t.today && bars.split(", ").length === t.days.length && !/Today/.test(bars)); ok(`${label} today is apart: ${note.slice(0, 160)}`, note.includes(`Today is still counting: ${t.people.today} `) && note.includes(`through ${shown}`)); }
        else ok("Year marks the unfinished month", /so far: \d+$/.test(bars)); if (d === 1) ok("Today claims no change", !/% (more|fewer)/.test(r.text)); }
      if (out && (name === "webkit") && (w === 390 || w === 1280) && d !== 1) await p.screenshot({ path: `${out}/adm-${w}-${label}.png`, fullPage: true });
    }
    await p.getByRole("button", { name: "Europe" }).click(); ok("map zooms", (await p.locator("[data-map]").getAttribute("viewBox")) === "640 85 260 146");
    if (out && name === "webkit" && w === 390) await p.locator("[data-panel=map]").screenshot({ path: `${out}/adm-europe.png` });
    await p.getByRole("button", { name: "World", exact: true }).click(); await p.locator("[data-map]").evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" })); await p.waitForTimeout(250); await p.locator("[data-spot]").first()[w < 768 ? "tap" : "click"]({ force: true }); await p.waitForTimeout(150); { const said = await p.locator("[data-panel=map] p[aria-live]").textContent(); ok("touching a spot names it: " + said, /\d+ (person|people)/.test(said)); }
    await p.getByRole("button", { name: "Look-alike page" }).click(); ok("page filter", (await p.locator("[data-pages] li").count()) === 2);
    mode = "empty"; await p.getByRole("button", { name: "Week" }).click(); await p.waitForTimeout(300); const e = await look(); ok("empty week " + e.head, e.head === "0 people visited in the last 7 full days" && e.over <= 0);
    ok("no warning when complete", !(await p.locator("[data-incomplete]").count()));
    mode = "partial"; await p.getByRole("button", { name: "Month" }).click(); await p.waitForTimeout(300); ok("says when incomplete", /not complete/.test(await p.locator("[data-incomplete]").innerText()) && (await look()).over <= 0);
    if (out && name === "webkit" && w !== 768) await p.screenshot({ path: `${out}/adm-${w}-incomplete.png` });
    mode = "fail"; await p.getByRole("button", { name: "Week" }).click(); await p.waitForTimeout(100); await p.getByRole("button", { name: "Month" }).click(); await p.waitForTimeout(300); ok("failure message, users still shown", /did not load/.test(await p.innerText("body")) && /sam@example.com/.test(await p.innerText("body")));
    mode = "ok"; await p.getByRole("button", { name: "Try again" }).click(); await p.waitForTimeout(300); ok("try again works", await p.locator("[data-headline]").count() === 1);
    for (const x of bad) fails.push(`${name} ${w}: ${x}`); await b.close();
  }));
}
await Promise.all(Object.entries({ webkit, chromium, firefox }).filter(([n]) => !only || n === only).map(([n, e]) => run(n, e)));
console.log(fails.join("\n")); console.log(`${pass} passed, ${fails.length} failed`); process.exit(fails.length ? 1 : 0);
