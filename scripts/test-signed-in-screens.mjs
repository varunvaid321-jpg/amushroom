// Signed-in screens across tiers, engines and widths (Playwright EMULATION, not real devices).
// Usage: node scripts/test-signed-in-screens.mjs [base=https://orangutany.com] [shotDir]
// Fakes /api/auth/me, /api/quota and /api/user/uploads; every /api/stripe/* call is ABORTED (no payment traffic).
import { chromium, webkit, firefox } from "playwright"; import fs from "node:fs";
const BASE = process.argv[2] || "https://orangutany.com"; const SHOTS = process.argv[3];
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const img = "/images/logo.png";
const up = (i) => ({ id: "u" + i, createdAt: new Date(Date.now() - i * 864e5).toISOString(), imageCount: 2, primaryMatch: i % 2 ? "Laetiporus sulphureus" : "Amanita muscaria", primaryConfidence: 91 - i * 7, mixedSpecies: false, consistencyMessage: null, userStory: i === 1 ? "Found on an oak log near the trail, bright orange shelves." : null, coverImageUrl: img, coverFileName: "a.jpg", previewImages: [], topMatches: [{ rank: 1, scientificName: "Laetiporus sulphureus", commonName: "Chicken of the Woods", confidence: 90 }] });
const STATES = {
  free: { user: { id: 1, email: "sam@example.com", name: "Sam Lee", tier: "free" }, quota: { tier: "free", used: 2, limit: 5 } },
  "free-out": { user: { id: 1, email: "sam@example.com", name: "Sam Lee", tier: "free" }, quota: { tier: "free", used: 5, limit: 5 } },
  "pro-monthly": { user: { id: 2, email: "c@example.com", name: "Christopher Montgomery", tier: "pro" }, quota: { tier: "pro", used: 40, limit: null } },
  "pro-lifetime": { user: { id: 3, email: "l@example.com", name: "Maximiliana-Alexandrinova Konstantinopoulou", tier: "pro_lifetime" }, quota: { tier: "pro_lifetime", used: 3, limit: null } },
};
const PAGES = ["/", "/upgrade", "/account/billing", "/learn", "/about"];
const fails = []; let n = 0;
for (const [ename, eng] of Object.entries({ chromium, webkit, firefox })) {
  const b = await eng.launch();
  for (const [sname, st] of Object.entries(STATES)) for (const w of [390, 1280]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 } });
    await ctx.route("**/api/stripe/**", (r) => r.abort());
    await ctx.route("**/api/auth/me", (r) => r.fulfill({ json: { user: st.user, isAdmin: false } }));
    await ctx.route("**/api/quota**", (r) => r.fulfill({ json: st.quota }));
    await ctx.route("**/api/user/uploads**", (r) => r.fulfill({ json: { uploads: [1, 2, 3].map(up) } }));
    await ctx.route("**/api/track**", (r) => r.fulfill({ json: {} }));
    for (const path of PAGES) {
      const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message.slice(0, 90)));
      n++;
      try {
        await p.goto(BASE + path, { waitUntil: "load", timeout: 45000 }); await p.waitForTimeout(1500);
        const r = await p.evaluate(() => {
          const ovf = document.documentElement.scrollWidth - innerWidth;
          const t = document.body.innerText;
          const off = [...document.querySelectorAll("button,a,h1,h2,span")].filter((e) => { const x = e.getBoundingClientRect(); if (!(e.offsetParent && x.width > 0 && (x.right > innerWidth + 1 || x.left < -1))) return false; for (let a = e.parentElement; a; a = a.parentElement) { if (/auto|scroll|hidden|clip/.test(getComputedStyle(a).overflowX)) return false; } return true; }).map((e) => e.textContent.trim().slice(0, 25)).slice(0, 3);
          return { ovf, off, hasMonthly: /Pro Monthly/.test(t), hasLifetime: /Pro Lifetime/.test(t), max: /\bMax\b/.test(t), annual: /Pro Annual/i.test(t) };
        });
        const bad = [];
        if (r.ovf > 1) bad.push("sideways scroll " + r.ovf + "px");
        if (r.off.length) bad.push("off-screen: " + r.off.join(" | "));
        if (errs.length) bad.push("page error: " + errs[0]);
        if (r.max) bad.push("mentions Max plan"); if (r.annual) bad.push("mentions Pro Annual");
        if (path === "/" && sname === "pro-monthly" && !r.hasMonthly) bad.push("badge missing 'Pro Monthly'");
        if (path === "/" && sname === "pro-lifetime" && !r.hasLifetime) bad.push("badge missing 'Pro Lifetime'");
        if (bad.length) fails.push(`${ename} ${w} ${sname} ${path}: ${bad.join("; ")}`);
        if (SHOTS && ename === "webkit") await p.screenshot({ path: `${SHOTS}/${sname}-${w}${path.replace(/\//g, "_") || "_home"}.png` });
      } catch (e) { fails.push(`${ename} ${w} ${sname} ${path}: load failed ${e.message.slice(0, 60)}`); }
      await p.close();
    }
    await ctx.close();
  }
  await b.close();
}
console.log(fails.join("\n")); console.log(`${n - fails.length}/${n} pass`);
process.exit(fails.length ? 1 : 0);
