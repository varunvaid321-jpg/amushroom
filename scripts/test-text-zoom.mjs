// Home page at 100% and 200% text size. No sideways scroll, no text cut off, overlapping or broken inside a
// word, no squeezed logo, and at 100% the same layout as before. Fake API, outside network blocked, no scan is sent.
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

async function measure(base, width, zoom, state) {
  const photo = state === "photo";
  const ctx = await browser.newContext({ viewport: { width, height: 844 } });
  const errors = [];
  await ctx.route((u) => u.hostname !== "localhost", (r) => (r.request().resourceType() === "image" ? process.env.REAL_PHOTOS ? r.continue() : r.fulfill({ contentType: "image/png", body: PNG }) : r.abort()));
  await ctx.route("**/api/**", (r) => {
    const p = new URL(r.request().url()).pathname;
    if (p === "/api/auth/me") return r.fulfill({ json: state === "signed in" ? { user: { id: 1, name: "Maximiliana Example", email: "a@example.com", tier: "free" }, isAdmin: true } : { user: null, isAdmin: false } });
    if (p === "/api/quota") return r.fulfill({ json: { tier: "anonymous", limit: 3, used: 0, remaining: 3 } });
    if (p === "/api/user/uploads") return r.fulfill({ json: { uploads: [] } });
    if (p.includes("identify")) errors.push("a scan was sent");
    return r.fulfill({ json: {} });
  });
  await ctx.addInitScript(() => localStorage.setItem("orangutany_consent", "denied"));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(base, { waitUntil: "load" });
  await page.waitForSelector("footer");
  await page.getByRole("button", { name: state === "signed in" ? "Logout" : /^Sign up/i }).first().waitFor({ state: "attached" });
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
    // Every word on the page, by the box its letters really take up.
    const text = [], words = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let t; (t = walk.nextNode()); ) {
      const e = t.parentElement;
      if (!t.data.trim() || !seen(e) || e.closest("script,style,option,select,.sr-only,[role=dialog]")) continue;
      for (const w of t.data.matchAll(/[^\s-]+/g)) {
        const range = document.createRange();
        range.setStart(t, w.index); range.setEnd(t, w.index + w[0].length);
        const rects = [...range.getClientRects()].filter((r) => r.width > 0.5);
        if (!rects.length) continue;
        if (rects.some((r) => Math.abs(r.top - rects[0].top) > r.height / 2)) text.push(`broken word "${w[0]}"`);
        for (const r of rects) {
          if (r.right > vw + 1 || r.left < -1) text.push(`past the edge "${w[0]}"`);
          for (let a = e; a && a !== document.body; a = a.parentElement) {
            const s = getComputedStyle(a);
            const box = s.overflowX !== "visible" || s.borderLeftWidth !== "0px" || a.tagName === "BUTTON";
            const b = a.getBoundingClientRect();
            if (box && (r.left < b.left - 1 || r.right > b.right + 1 || (r.top + r.bottom) / 2 < b.top || (r.top + r.bottom) / 2 > b.bottom)) { text.push(`outside its box "${w[0]}"`); break; }
          }
          words.push({ w: w[0], t, r });
        }
      }
    }
    for (const b of document.querySelectorAll("header button, header img")) { const r = b.getBoundingClientRect(); if (seen(b)) words.push({ w: name(b), t: b, r }); }
    for (let i = 0; i < words.length; i++) for (let j = i + 1; j < words.length; j++) {
      const a = words[i], b = words[j];
      if (a.t === b.t || a.t.contains(b.t) || b.t.contains(a.t)) continue;
      const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (x > 1 && y > 0.35 * Math.min(a.r.height, b.r.height)) text.push(`overlap ${a.w} / ${b.w}`);
    }
    for (const i of document.querySelectorAll("header img, footer img")) { const r = i.getBoundingClientRect(); if (r.height && Math.abs(r.width / r.height / (i.naturalWidth / i.naturalHeight) - 1) > 0.05) text.push("squeezed logo"); }
    // What people see: text, controls, pictures and tiles. Plain wrappers without a look of their own are left out.
    const boxes = [...document.querySelectorAll("header *, section *, footer *")].filter((e) => !e.closest("svg") || e.tagName === "svg")
      .filter((e) => /^(BUTTON|A|SELECT|IMG|svg|INPUT)$/.test(e.tagName) || e.matches(".border-dashed") || [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()))
      .filter((e) => e.getClientRects().length)
      .map((e) => { const r = e.getBoundingClientRect(); return [name(e), ...[r.x, r.y + scrollY, r.width, r.height].map(Math.round)].join(","); });
    return { scroll: document.documentElement.scrollWidth, vw, past, cut, text: [...new Set(text)], boxes };
  });
  // Every region: its whole name must be readable, in the closed list or in the line below it.
  if (state === "empty") {
    const list = page.locator("#in-season select");
    for (const slug of await list.locator("option").evaluateAll((o) => o.map((x) => x.value))) {
      await list.selectOption(slug);
      const fault = await list.evaluate((s) => {
        const c = getComputedStyle(s), pen = document.createElement("canvas").getContext("2d"), want = s.selectedOptions[0].text;
        pen.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
        const room = s.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight);
        const line = document.querySelector("[data-region-name]"), r = line?.getBoundingClientRect();
        const below = !!r && r.width > 1 && line.textContent === want && r.left >= 0 && r.right <= document.documentElement.clientWidth && line.scrollWidth <= line.clientWidth + 1;
        return pen.measureText(want).width > room + 1 && !below ? `region name cut "${want}"` : "";
      });
      if (fault) m.text.push(fault);
    }
  }
  // The header stays on screen at 100%; at 200% it must scroll away and not cover the upload area.
  const top = await page.evaluate(async () => { scrollTo(0, 1500); await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 100))); const b = document.querySelector("header").getBoundingClientRect().bottom; scrollTo(0, 0); return b; });
  if (zoom === 100 ? top < 60 : top > 0) errors.push(`header bottom at ${top} after scrolling`);
  if (shots && engine !== "firefox") await page.screenshot({ path: `${shots}/${engine}-${width}-${zoom}${state === "empty" ? "" : "-" + state.replace(" ", "-")}-${base === fixed ? "after" : "before"}.png`, fullPage: true });
  await ctx.close();
  return { ...m, errors };
}

const cases = [];
for (const w of [320, 390, 768, 1280]) for (const z of [100, 200]) for (const p of ["empty", "photo", "signed in"]) cases.push([w, z, p]);
await Promise.all([0, 1, 2].map(async (k) => {
  for (let i = k; i < cases.length; i += 3) {
    const [w, z, p] = cases[i];
    const a = await measure(fixed, w, z, p);
    const b = before && z === 100 ? await measure(before, w, z, p) : null;
    const moved = b && z === 100 ? (a.boxes.length === b.boxes.length ? a.boxes.flatMap((x, j) => (!same(x, b.boxes[j]) ? [`${b.boxes[j]} -> ${x}`] : [])) : ["different elements"]) : [];
    const ok = a.scroll <= a.vw && !a.cut.length && !a.past.length && !a.text.length && !a.errors.length && !moved.length;
    n++; if (!ok) bad++;
    console.log(ok ? "PASS" : "FAIL", engine, w, `${z}%`, p, `width ${a.scroll}/${a.vw}`, b && !moved.length ? "same place as before" : "",
      ok ? "" : "\n   " + JSON.stringify({ past: a.past.slice(0, 6), cut: a.cut.slice(0, 6), text: a.text.slice(0, 14), errors: a.errors.slice(0, 2), moved: moved.slice(0, 4) }));
  }
}));
await browser.close();
console.log(`${engine}: ${n - bad} of ${n} pass`);
process.exit(bad ? 1 : 0);
