// UI test matrix (Playwright EMULATION, not real devices).
// Usage: node scripts/ui-matrix.mjs [baseUrl=http://localhost:3061] [outDir=./ui-matrix-out]
// Checks every engine x viewport x login state for: horizontal scroll, header elements overlapping,
// header text running off-screen, and page JS errors. Login states are simulated by answering /api/auth/me.
import { chromium, webkit, firefox } from "playwright";
import fs from "node:fs";

const BASE = process.argv[2] || "http://localhost:3061";
const OUT = process.argv[3] || "ui-matrix-out";
fs.mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [
  ["small-phone", 320, 568], ["galaxy-s-360", 360, 780], ["iphone-se", 375, 667], ["z-fold-folded", 344, 882],
  ["iphone-15", 390, 844], ["iphone-15-pro", 393, 852], ["galaxy-s24", 412, 915], ["z-flip", 412, 1004],
  ["iphone-pro-max", 430, 932], ["surface-duo-1screen", 540, 720], ["iphone-landscape", 844, 390],
  ["z-fold-open", 884, 1104], ["ipad-mini", 768, 1024], ["ipad-air", 820, 1180], ["ipad-landscape", 1024, 768],
  ["surface-duo-span", 1114, 720], ["laptop", 1280, 800], ["laptop-l", 1440, 900], ["desktop", 1920, 1080], ["desktop-4k", 2560, 1440],
];
const LONG = "Maximiliana-Alexandrinova Konstantinopoulou";
const STATES = {
  "logged-out": { user: null, isAdmin: false },
  free: { user: { id: 1, email: "sam@example.com", name: "sam lee", tier: "free" }, isAdmin: false },
  pro: { user: { id: 2, email: "c@example.com", name: "Christopher Montgomery", tier: "pro" }, isAdmin: false },
  admin: { user: { id: 3, email: "v@example.com", name: "varun vaid", tier: "pro_lifetime" }, isAdmin: true },
  "long-name": { user: { id: 4, email: "x@example.com", name: LONG, tier: "free" }, isAdmin: false },
};
const ALL = { chromium, webkit, firefox };
const pick = (process.env.ENGINES || "chromium,webkit,firefox").split(",");
const ENGINES = Object.fromEntries(Object.entries(ALL).filter(([k]) => pick.includes(k)));
const onlyStates = process.env.STATES ? process.env.STATES.split(",") : null;

const checkFn = () => {
  const W = document.documentElement.clientWidth;
  const header = document.querySelector("header");
  const rng = document.createRange();
  const items = [...header.querySelectorAll("img,button,span,a")].filter((e) => e.offsetParent).map((e) => {
    let r = e.getBoundingClientRect();
    if (e.tagName === "SPAN" && e.firstChild && e.firstChild.nodeType === 3) { rng.selectNodeContents(e); r = rng.getBoundingClientRect(); }
    return { t: e.textContent.trim().slice(0, 16) || e.tagName, r, e };
  }).filter((x) => x.r.width > 0);
  const leaf = items.filter((x) => !items.some((o) => o.e !== x.e && x.e.contains(o.e)));
  const overlaps = [];
  for (let i = 0; i < leaf.length; i++) for (let j = i + 1; j < leaf.length; j++) {
    const a = leaf[i].r, c = leaf[j].r;
    if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) overlaps.push(`${leaf[i].t} | ${leaf[j].t}`);
  }
  const offscreen = leaf.filter((x) => x.r.right > W + 0.5 || x.r.left < -0.5).map((x) => x.t);
  return { hscroll: document.documentElement.scrollWidth > W + 1, overlaps, offscreen };
};

const rows = []; let fails = 0;
for (const [ename, engine] of Object.entries(ENGINES)) {
  const browser = await engine.launch();
  for (const [sname, me] of Object.entries(STATES)) {
    if (onlyStates && !onlyStates.includes(sname)) continue;
    for (const [vname, w, h] of VIEWPORTS) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w < 600 ? 2 : 1, hasTouch: w < 1024 });
      const page = await ctx.newPage();
      const errs = [];
      page.on("pageerror", (e) => errs.push(e.message));
      await page.route("**/api/auth/me", (r) => r.fulfill({ json: me }));
      await page.route("**/api/quota*", (r) => r.fulfill({ json: { remaining: 3, limit: 3, tier: me.user?.tier || "anonymous" } }));
      await page.route("**/api/track", (r) => r.fulfill({ json: { ok: true } }));
      const guard = setTimeout(() => ctx.close().catch(() => {}), 120000);
      try {
        await page.goto(BASE + "/", { waitUntil: "load", timeout: 90000 });
        await page.waitForTimeout(1200);
        const r = await page.evaluate(checkFn);
        const ok = !r.hscroll && !r.overlaps.length && !r.offscreen.length && !errs.length;
        if (!ok) { fails++; await page.screenshot({ path: `${OUT}/FAIL-${ename}-${sname}-${vname}.png`, clip: { x: 0, y: 0, width: w, height: Math.min(h, 140) } }); }
        rows.push({ engine: ename, state: sname, viewport: `${vname} ${w}x${h}`, ok, ...r, errors: errs.slice(0, 2) });
      } catch (e) { fails++; rows.push({ engine: ename, state: sname, viewport: `${vname} ${w}x${h}`, ok: false, errors: [String(e).slice(0, 120)] }); }
      if (["small-phone", "iphone-15", "z-fold-folded", "desktop"].includes(vname) && ename !== "firefox")
        await page.screenshot({ path: `${OUT}/${ename}-${sname}-${vname}.png`, clip: { x: 0, y: 0, width: w, height: Math.min(h, 140) } }).catch(() => {});
      clearTimeout(guard);
      await ctx.close().catch(() => {});
    }
  }
  await browser.close();
}
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(rows, null, 2));
const total = rows.length;
console.log(`UI matrix (emulation): ${total - fails}/${total} passed, ${fails} failed`);
for (const r of rows.filter((x) => !x.ok)) console.log(`FAIL ${r.engine} ${r.state} ${r.viewport}`, JSON.stringify({ o: r.overlaps, off: r.offscreen, h: r.hscroll, e: r.errors }));
process.exit(fails ? 1 : 0);
