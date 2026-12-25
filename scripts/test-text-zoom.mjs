// Upload screen at 100% and 200% text size. No sideways scroll, nothing cut off, and at 100% the same
// layout as before. Fake API, outside network blocked, no scan is sent.
// node scripts/test-text-zoom.mjs <chromium|webkit|firefox> <fixed url> [url of the version before]
import * as pw from "playwright";
const [engine, fixed, before] = process.argv.slice(2);
const shots = process.env.SHOTS;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const browser = await pw[engine].launch();
let bad = 0, n = 0;
// 1 px is allowed: the same version compared with itself also flips by 1 px (rounding of the logo width).
const split = (x) => { const p = x.split(","); return [p.slice(0, -4).join(","), p.slice(-4).map(Number)]; };
const same = (x, y) => { const [m, a] = split(x), [k, b] = split(y); return m === k && a.every((v, i) => Math.abs(v - b[i]) <= 1); };

async function measure(base, width, zoom, photo) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 } });
  const errors = [];
  await ctx.route((u) => u.hostname !== "localhost", (r) => (r.request().resourceType() === "image" ? r.fulfill({ contentType: "image/png", body: PNG }) : r.abort()));
  await ctx.route("**/api/**", (r) => {
    const p = new URL(r.request().url()).pathname;
    if (p === "/api/auth/me") return r.fulfill({ json: { user: null, isAdmin: false } });
    if (p === "/api/quota") return r.fulfill({ json: { tier: "anonymous", limit: 3, used: 0, remaining: 3 } });
    if (p.includes("identify")) errors.push("a scan was sent");
    return r.fulfill({ json: {} });
  });
  await ctx.addInitScript(() => localStorage.setItem("orangutany_consent", "denied"));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(base, { waitUntil: "load" });
  await page.waitForSelector("footer");
  if (zoom !== 100) await page.addStyleTag({ content: `html{font-size:${zoom}% !important}` });
  if (photo) await page.locator('#upload input[type=file]').first().setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await page.evaluate(() => document.fonts.ready);
  // Load every picture first: a lazy one that is still missing has another size.
  await page.evaluate(() => Promise.all([...document.images].map((i) => { i.loading = "eager"; return i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 8000); }); })));
  await page.waitForTimeout(400);
  const m = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const name = (e) => `${e.tagName.toLowerCase()} "${(e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 30)}"`;
    const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== "hidden"; };
    const past = [...document.querySelectorAll("h1,h2,p,a,button,select,label,span")].filter(seen)
      .filter((e) => { const r = e.getBoundingClientRect(); return r.right > vw + 1 || r.left < -1; }).map(name);
    // A photo tile hides what does not fit, so its label and buttons must lie inside it.
    const cut = [];
    for (const t of document.querySelectorAll("#upload .border-dashed")) {
      const b = t.getBoundingClientRect();
      for (const e of t.querySelectorAll("button,span")) {
        const r = e.getBoundingClientRect();
        if (seen(e) && (r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 1 || r.bottom > b.bottom + 1)) cut.push(name(e));
      }
    }
    // What people see: text, controls, pictures and tiles. Plain wrappers without a look of their own are left out.
    const boxes = [...document.querySelectorAll("section *, footer *")].filter((e) => !e.closest("svg") || e.tagName === "svg")
      .filter((e) => /^(BUTTON|A|SELECT|IMG|svg|INPUT)$/.test(e.tagName) || e.matches(".border-dashed") || [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()))
      .map((e) => { const r = e.getBoundingClientRect(); return [name(e), ...[r.x, r.y + scrollY, r.width, r.height].map(Math.round)].join(","); });
    return { scroll: document.documentElement.scrollWidth, vw, past, cut, boxes };
  });
  if (shots && engine !== "firefox") await page.screenshot({ path: `${shots}/${engine}-${width}-${zoom}${photo ? "-photo" : ""}-${base === fixed ? "after" : "before"}.png`, fullPage: true });
  await ctx.close();
  return { ...m, errors };
}

const cases = [];
for (const w of [320, 390, 768, 1280]) for (const z of [100, 200]) for (const p of [false, true]) cases.push([w, z, p]);
await Promise.all([0, 1].map(async (k) => {
  for (let i = k; i < cases.length; i += 2) {
    const [w, z, p] = cases[i];
    const a = await measure(fixed, w, z, p);
    const b = before ? await measure(before, w, z, p) : null;
    const moved = b && z === 100 ? (a.boxes.length === b.boxes.length ? a.boxes.flatMap((x, j) => (!same(x, b.boxes[j]) ? [`${b.boxes[j]} -> ${x}`] : [])) : ["different elements"]) : [];
    const ok = a.scroll <= a.vw && !a.cut.length && !a.past.length && !a.errors.length && !moved.length;
    n++; if (!ok) bad++;
    console.log(ok ? "PASS" : "FAIL", engine, w, `${z}%`, p ? "1 photo" : "empty", `width ${a.scroll}/${a.vw}`, b ? `(before ${b.scroll}, cut off ${b.cut.length})` : "",
      ok ? "" : JSON.stringify({ past: a.past.slice(0, 6), cut: a.cut.slice(0, 6), errors: a.errors.slice(0, 2), moved: moved.slice(0, 4) }));
  }
}));
await browser.close();
console.log(`${engine}: ${n - bad} of ${n} pass`);
process.exit(bad ? 1 : 0);
