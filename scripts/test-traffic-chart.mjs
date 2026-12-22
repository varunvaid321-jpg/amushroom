// Admin traffic in a real browser, FAKE data only: a number on every dot, last dot is today in Toronto, no overlap,
// swipe hint when the chart scrolls, and the card, chart, 7-day list and Traffic Quality all agree.
// Usage: node scripts/test-traffic-chart.mjs <screenshot dir>, with the built frontend on localhost:3107
import { chromium, webkit } from "playwright";
const out = process.argv[2];
const day = (i) => { const d = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date()) + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - i); return d.toISOString().slice(0, 10); };
const many = (f) => Array.from({ length: 30 }, (_, i) => ({ day: day(i), count: f(i), other: i % 3, bots: i % 5 }));
const sets = {
  live: [[3, 39], [2, 25], [1, 12]].map(([i, count]) => ({ day: day(i), count, other: 1, bots: 2 })),
  full: many((i) => 100 + (i * 37) % 160),
  big: many((i) => 1200 + (i * 3701) % 11000),
  unknown: [{ day: day(1), count: 0, other: 5, bots: 0 }],
  none: [],
};
const sum = (a, k) => a.reduce((s, d) => s + d[k], 0);
let fail = 0, pass = 0;
async function run(en, eng) {
  const b = await eng.launch();
  for (const [k, data] of Object.entries(sets)) await Promise.all([320, 390, 1280].flatMap((w) => ["America/Toronto", "Asia/Tokyo"].map(async (tz) => {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 }, timezoneId: tz, locale: "en-CA", deviceScaleFactor: 2 });
    await ctx.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.abort());
    await ctx.route("**/api/**", (r) => { const u = r.request().url();
      if (/auth\/me/.test(u)) return r.fulfill({ json: { user: { id: 3, email: "admin@example.com", name: "Admin", tier: "pro_lifetime" }, isAdmin: true } });
      if (/page-views-by-day/.test(u)) return r.fulfill({ json: { data } });
      if (/admin\/visitors/.test(u)) return r.fulfill({ json: { summary: {}, visitors: ["iPhone; Safari/604.1", "Windows; Chrome/145 Safari", "Android; Chrome/145 Safari"].map((ua, i) => ({ ip: "192.0.2." + i, userAgent: "Mozilla/5.0 (" + ua, country: "US", city: "San Francisco", hits: 1234 * (i + 1), scans: 0, firstSeen: "2026-12-20T00:00:00Z", lastSeen: "2026-12-21T00:00:00Z", type: "browser" })) } });
      if (/admin\/events/.test(u)) return r.fulfill({ json: { events: ["browser", "browser", "bot", "browser", "signed_in", "unknown"].map((visitor, i) => ({ id: i, burst: i < 2, event: "guide_view", user_id: null, user_name: visitor === "signed_in" ? "Maximiliana Konstantinopoulou" : null, user_email: null, metadata: "{}", ip: "192.0.2." + i, country: "SG", city: "Singapore", user_agent: "x", created_at: new Date(Date.now() - i * 6e4).toISOString(), visitor })) } });
      return r.fulfill({ status: 404, json: {} }); });
    const p = await ctx.newPage(); const bad = []; p.on("pageerror", (e) => bad.push(e.message.slice(0, 100)));
    const ok = (name, c) => { if (!c) bad.push(name); };
    await p.goto("http://localhost:3107/admin"); await p.waitForSelector("text=/Traffic Trend/i", { timeout: 20000 }).catch(() => bad.push("no section")); await p.waitForTimeout(500);
    await p.getByRole("button", { name: /Page Views/ }).first().click().catch(() => bad.push("no card"));
    const r = await p.evaluate(() => {
      const box = (e) => e.getBoundingClientRect(); const hit = (a, z) => a.left < z.right - 0.5 && z.left < a.right - 0.5 && a.top < z.bottom - 3 && z.top < a.bottom - 3;
      const svg = document.querySelector("[data-chart=traffic]"); const counts = [...document.querySelectorAll("[data-chart=traffic] [data-count]")]; const days = [...document.querySelectorAll("[data-chart=traffic] [data-day]")];
      const clash = (l) => l.some((e, i) => i && hit(box(l[i - 1]), box(e))); const sc = svg?.parentElement; const s = svg && box(svg);
      return { n: counts.length, clash: clash(counts) || clash(days), cut: svg ? [...svg.querySelectorAll("text")].filter((t) => box(t).left < s.left - 0.5 || box(t).right > s.right + 0.5).length : 0,
        lastDay: days.at(-1)?.dataset.day, label: days.at(-1)?.textContent, page: document.documentElement.scrollWidth - innerWidth,
        scrolls: sc ? sc.scrollWidth > sc.clientWidth + 1 : false, atEnd: sc ? sc.scrollLeft + sc.clientWidth >= sc.scrollWidth - 2 : true, hint: !!document.querySelector("[data-swipe-hint]"), focusable: sc?.tabIndex === 0,
        types: [...document.querySelectorAll("[data-traffic-type]")].map((e) => e.firstElementChild.textContent.replace(/\D/g, "")).map(Number), tight: [...document.querySelectorAll("[data-traffic-type]")].filter((e) => [...e.children].some((c) => { const g = document.createRange(); g.selectNodeContents(c); return box(g).left < box(e).left || box(g).right > box(e).right; })).length, labels: [...document.querySelectorAll("[data-visitor]")].map((e) => e.textContent), labelCut: [...document.querySelectorAll("[data-visitor]")].filter((e) => e.scrollWidth > e.clientWidth || e.offsetHeight > 26).length, bursts: document.querySelectorAll("[data-burst]").length, whoCut: [...document.querySelectorAll("[data-who]")].filter((e) => e.textContent === "anon" && e.scrollWidth > e.clientWidth).length, text: document.body.innerText };
    });
    const total = sum(data, "count"), fmt = (n) => n.toLocaleString("en-CA");
    const want = { live: 4, full: 30, big: 30, unknown: 2, none: 0 }[k];
    ok(`dots ${r.n}`, r.n === want); ok("overlap", !r.clash); ok(`cut ${r.cut}`, !r.cut); ok(`page overflow ${r.page}`, r.page <= 0);
    if (want) ok("last dot is today", r.lastDay === day(0) && r.label === "Today");
    ok(`labels ${r.labels}`, r.labels.join() === "Browser (unverified),Browser (unverified),Known bot,Browser (unverified),Signed in,Unknown" && r.bursts === 2); ok("label cut", !r.labelCut); ok("name cut", !r.whoCut); ok("opens at today", r.atEnd); ok(`quality text outside its box ${r.tight}`, !r.tight); ok("hint matches scrolling", r.hint === r.scrolls && (!r.scrolls || r.focusable));
    if (k === "none") ok("quality empty", /No traffic data yet/.test(r.text)); else ok(`quality ${r.types}`, JSON.stringify(r.types) === JSON.stringify([total, sum(data, "other"), sum(data, "bots")]));
    if (want >= 7) { const seven = data.slice(0, 7); ok("7-day list total", r.text.includes("7-day total") && r.text.includes(fmt(sum(seven, "count")))); ok("today marked", /today, still counting/.test(r.text)); ok("total shown twice", r.text.split(fmt(total)).length > 2); }
    if (en === "webkit" && tz === "America/Toronto" && k !== "none") {
      const card = p.locator("[data-chart=traffic]").locator("xpath=ancestor::*[.//h3][1]");
      const shot = (n) => card.screenshot({ path: `${out}/traffic-${k}-${w}${n}.png` });
      await shot("");
      if (r.scrolls) { await p.evaluate(() => { document.querySelector("[data-chart=traffic]").parentElement.scrollLeft = 0; }); await shot("-start"); }
      if (k === "big") await p.locator("[data-traffic-type]").first().locator("xpath=../..").screenshot({ path: `${out}/quality-${w}.png` });
    }
    if (en === "webkit" && k === "live" && tz === "America/Toronto") await p.locator("[data-visitor]").first().locator("xpath=ancestor::*[.//h3][1]").screenshot({ path: `${out}/activity-${w}.png` });
    if (w !== 1280) { await p.addStyleTag({ content: "html{font-size:200%}" }); await p.waitForTimeout(200); const o = await p.evaluate(() => { const c = document.querySelector("[data-chart=traffic]")?.parentElement?.parentElement; return c ? c.scrollWidth - c.clientWidth : 0; }); ok(`200% text overflow ${o}`, o <= 0); }
    if (bad.length) fail++; else pass++; console.log(bad.length ? "FAIL" : "PASS", en, k, w, tz, bad.join("|")); await ctx.close();
  })));
  await b.close();
}
await Promise.all([run("webkit", webkit), run("chromium", chromium)]);
console.log(`${pass}/${pass + fail} pass`); process.exit(fail ? 1 : 0);
