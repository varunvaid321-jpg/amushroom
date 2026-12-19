// Browser test: the app records a page_view for every page and tags clicks into the guide by section.
// Usage: node scripts/test-route-tracker.mjs [base=http://localhost:3797]
import { chromium, webkit, firefox } from "playwright";
const BASE = process.argv[2] || "http://localhost:3797";
const fails = []; let n = 0; const ok = (c, m) => { n++; if (!c) fails.push(m); };
for (const [ename, eng] of Object.entries({ chromium, webkit, firefox })) {
  const b = await eng.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 900 } });
  const sent = [];
  await ctx.route("**/api/track", async (r) => { try { sent.push(JSON.parse(r.request().postData() || "{}")); } catch {} return r.fulfill({ json: { ok: true } }); });
  await ctx.route("https://guide.orangutany.com/**", (r) => r.fulfill({ body: "<html><body>guide</body></html>", contentType: "text/html" }));
  await ctx.route("**/api/stripe/**", (r) => r.abort());
  const p = await ctx.newPage();
  await p.goto(BASE + "/", { waitUntil: "load" }); await p.waitForTimeout(1500);
  ok(sent.filter((e) => e.event === "page_view" && e.metadata?.page === "/").length === 1, `${ename}: home page_view sent exactly once (got ${sent.filter((e) => e.event === "page_view" && e.metadata?.page === "/").length})`);
  await p.goto(BASE + "/learn", { waitUntil: "load" }); await p.waitForTimeout(1000);
  ok(sent.some((e) => e.event === "page_view" && e.metadata?.page === "/learn"), `${ename}: /learn page_view sent`);
  await p.goto(BASE + "/admin", { waitUntil: "load" }); await p.waitForTimeout(1000);
  ok(!sent.some((e) => e.metadata?.page?.startsWith?.("/admin")), `${ename}: /admin never tracked`);
  await p.goto(BASE + "/", { waitUntil: "load" }); await p.waitForTimeout(1200);
  const link = p.locator('[data-track-section="home_confusions"] a[href*="guide.orangutany.com"]').first();
  if (await link.count()) {
    const before = sent.length;
    const [popup] = await Promise.all([ctx.waitForEvent("page", { timeout: 5000 }).catch(() => null), link.click({ modifiers: [] }).catch(() => {})]);
    await p.waitForTimeout(800); if (popup) await popup.close();
    const ev = sent.slice(before).find((e) => e.event === "button_click" && e.metadata?.button === "guide_link");
    ok(ev && ev.metadata.section === "home_confusions" && ev.metadata.from === "/", `${ename}: confusions → guide click tagged (${JSON.stringify(ev)})`);
  } else ok(false, `${ename}: no guide link found in confusions section`);
  ok(sent.every((e) => JSON.stringify(e.metadata || {}).length < 600), `${ename}: every event small`);
  await b.close();
}
console.log(fails.join("\n")); console.log(`${n - fails.length}/${n} pass`); process.exit(fails.length ? 1 : 0);
