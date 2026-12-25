// The scan results screen from photo to saved scan: the real page, the real server with a throwaway database, and a
// stand-in for the paid ID service. Nobody (guest), Free and Pro. Nothing leaves this computer: outside connections
// from the server and from the page are stopped and counted. It tests our screen, not how good the ID service is.
// node scripts/test-results-screen.mjs <chromium|webkit|firefox> <url of a running build> [folder for pictures]
import http from "node:http"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { spawn } from "node:child_process";
import * as pw from "playwright"; import { createClient } from "@libsql/client";
const [engine, app, shots] = process.argv.slice(2), ROOT = new URL("..", import.meta.url).pathname;
if (fs.existsSync(ROOT + ".env")) { console.log("STOP: this folder has a .env file with real settings"); process.exit(1); }
const base = { chromium: 4610, webkit: 4620, firefox: 4630 }[engine], SITE = `http://localhost:${base}`, tmp = fs.mkdtempSync(path.join(os.tmpdir(), "results-"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// 1. The stand-in ID service. `next` is what it answers.
const S = (name, p, common, details = {}) => ({ name, probability: p, details: { common_names: common ? [common] : [], ...details } });
const answer = (suggestions, mushroom = true) => ({ result: { is_mushroom: { binary: mushroom }, classification: { suggestions } } });
let next = { status: 200, body: answer([]), delay: 0 }, asked = 0, answered = 0;
const stub = http.createServer((q, r) => { q.resume(); q.on("end", () => { asked++; const n = next; setTimeout(() => { r.writeHead(n.status, { "content-type": "application/json" }); r.end(JSON.stringify(n.body)); answered++; }, n.delay); }); });
await new Promise((r) => stub.listen(base + 1, "127.0.0.1", r));

// 2. The real server. It may only connect to this computer.
fs.writeFileSync(tmp + "/stay-home.mjs", `import net from "node:net"; import fs from "node:fs"; const c = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...a) { const o = Array.isArray(a[0]) ? a[0][0] : a[0], h = (o && typeof o === "object" ? o.host : a[1]) || "localhost";
 if (!["localhost", "127.0.0.1", "::1"].includes(h)) { fs.appendFileSync(${JSON.stringify(tmp + "/stopped.txt")}, h + "\\n"); process.nextTick(() => this.destroy(new Error("outside connection stopped"))); return this; } return c.apply(this, a); };`);
const srv = spawn(process.execPath, ["--import", tmp + "/stay-home.mjs", "server.js"], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], env: { PATH: process.env.PATH, HOME: tmp, NODE_ENV: "test", PORT: String(base + 2), APP_BASE_URL: SITE, TRUST_PROXY: "true",
  MUSHROOM_API_URL: `http://127.0.0.1:${base + 1}/id`, MUSHROOM_API_KEY: "stub", TURSO_DATABASE_URL: `file:${tmp}/t.db`, FREE_SCAN_LIMIT: "50", ANON_SCAN_LIMIT: "50", AUTH_RATE_LIMIT_ENABLED: "false", IDENTIFY_RATE_LIMIT_ENABLED: "false", ANON_IDENTIFY_PER_MINUTE: "500" } });
let log = ""; srv.stdout.on("data", (d) => (log += d)); srv.stderr.on("data", (d) => (log += d));

// 3. One address for the browser: /api goes to the server, the rest to the page.
const front = http.createServer((q, r) => {
  const to = q.url.startsWith("/api/") ? { host: "127.0.0.1", port: base + 2 } : { host: "localhost", port: new URL(app).port };
  const p = http.request({ ...to, path: q.url, method: q.method, headers: q.headers }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); });
  p.on("error", () => { r.writeHead(502); r.end("{}"); }); q.pipe(p);
});
await new Promise((r) => front.listen(base, "localhost", r));
for (let i = 0; i < 60; i++) { try { if ((await fetch(SITE + "/api/quota")).ok) break; } catch {} await wait(250); }

let pass = 0; const fails = [], outside = new Set();
const check = (what, ok, more = "") => { if (ok) pass++; else { fails.push(what); console.log(`FAIL ${engine} ${what} ${String(more).replace(/\s+/g, " ").slice(0, 420)}`); } };
const browser = await pw[engine].launch(), PHOTO = ROOT + "frontend/public/images/learn/anatomy-gills.jpg", PHOTO2 = ROOT + "frontend/public/images/learn/anatomy-fullmushroom.jpg", PIXEL = fs.readFileSync(PHOTO2);
const EAT = /reported for this species: (edible|medicinal)|safe to eat|edible \(choice\)/i, JUNK = /undefined|\bnull\b|NaN|\[object/;
const pics = (id) => id.replace(/[^a-z0-9]+/gi, "-");

// What the ID service says, and what the person must and must not see
const cases = [
  { id: "clear match", say: answer([S("Amanita muscaria", 0.93, "Fly Agaric", { edibility: "poisonous", gbif_id: "MUSCARIA" }), S("Russula emetica", 0.04, "Sickener", { edibility: "poisonous" })]),
    must: [/Fly Agaric/, /93%/, /Poisonous/, /never eat a wild mushroom/i], not: [/identification only/i] },
  { id: "deadly and edible about one species", say: answer([S("Amanita phalloides", 0.94, "Death Cap", { edibility: "edible", toxicity: "Fatal if eaten" }), S("Volvariella volvacea", 0.03, "Paddy Straw Mushroom", { edibility: "edible" })]),
    must: [/Death Cap/, /Deadly poisonous/, /disagrees with itself/, /treat it as dangerous/i], not: [/Share this find/], strong: true },
  { id: "deadly species hidden below the cards", say: answer([S("Agaricus campestris", 0.86, "Field Mushroom", { edibility: "choice" }), S("Agaricus arvensis", 0.05, "Horse Mushroom", { edibility: "edible" }), S("Agaricus bitorquis", 0.04, "Pavement Mushroom", { edibility: "edible" }), S("Amanita virosa", 0.03, "Destroying Angel", { edibility: "deadly" })]),
    must: [/Field Mushroom/, /Dangerous possible match: Destroying Angel \(3%, deadly\)/], not: [/Share this find/], strong: true },
  { id: "deadly runner-up on a card", say: answer([S("Agaricus campestris", 0.48, "Field Mushroom", { edibility: "choice" }), S("Amanita phalloides", 0.44, "Death Cap", { edibility: "deadly" })]),
    must: [/Field Mushroom/, /Death Cap/, /Deadly poisonous/, /uncertain/i], not: [], strong: true },
  { id: "name and number disagree", say: answer([S("Cantharellus cibarius", 0.91, "Golden Chanterelle", { edibility: "choice", gbif_id: "PHALLOIDES", taxonomy: { genus: "Cantharellus", family: "Hydnaceae" }, image: { value: "https://pictures.example.test/provider.jpg" } }), S("Hygrophoropsis aurantiaca", 0.04, "False Chanterelle")]),
    must: [/Golden Chanterelle/, /91%/], not: [/Death Cap/, /Did you know/i], noGuide: true },
  { id: "no match", say: answer([]), must: [/No likely matches found/, /No match is not a safe result/], not: [/%/, /Share this find/], strong: true, unsaved: true },
  { id: "only weak matches, one deadly", say: answer([S("Russula cyanoxantha", 0.12, "Charcoal Burner", { edibility: "edible" }), S("Amanita phalloides", 0.09, "Death Cap", { edibility: "deadly" })]),
    must: [/No likely matches found/, /Death Cap \(9%, deadly\)/, /No match is not a safe result/], not: [/Charcoal Burner/], strong: true },
  { id: "not a mushroom", say: answer([], false), must: [/couldn.t see a mushroom/i, /No match is not a safe result/], not: [/%/], strong: true, unsaved: true },
  { id: "not a mushroom, but with a match", say: answer([S("Agaricus campestris", 0.82, "Field Mushroom", { edibility: "edible" })], false), must: [/may not show a mushroom/, /Field Mushroom/], not: [/Share this find/], strong: true },
  { id: "sure match, no photo and few details", say: answer([S("Mycena testensis", 0.97, "")]), must: [/Mycena testensis/, /97%/, /never eat a wild mushroom/i], not: [], noPicture: true },
  { id: "part of the answer damaged", say: answer([S("Agaricus campestris", 0.9, "Field Mushroom", { edibility: "edible" }), { name: "Amanita virosa", probability: "high" }]), must: [/Part of the answer could not be read/, /Field Mushroom/], not: [/Share this find/], strong: true },
  { id: "long names", say: answer([S("Pseudohydropus-verylongepithetonomatopoeticus subsp. extraordinariissimus", 0.88, "Hemelbedekkende Reuzenparasolzwammenfamilie of the Northern Deciduous Woodlands", { edibility: "poisonous", toxicity: "poisonous" }), S("Russula emetica", 0.05, "Sickener")]), must: [/Reuzenparasolzwammenfamilie/, /Poisonous/], not: [] },
];
const numbers = JSON.parse(fs.readFileSync(ROOT + "species-gbif.json", "utf8")); // the Death Cap's own GBIF number, for the mismatch
cases.find((c) => c.noGuide).say.result.classification.suggestions[0].details.gbif_id = numbers["amanita phalloides"][0];
cases[0].say.result.classification.suggestions[0].details.gbif_id = numbers["amanita muscaria"][0];

let person = 0;
async function open(who, width = 390) {
  person++; const ip = `198.51.${base % 200}.${person}`;
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, extraHTTPHeaders: { "x-forwarded-for": ip, "cf-connecting-ip": ip } });
  await ctx.route((u) => u.hostname !== "localhost" && u.protocol !== "blob:" && u.protocol !== "data:", (r) => { outside.add(new URL(r.request().url()).hostname); return r.request().resourceType() === "image" ? r.fulfill({ contentType: "image/jpeg", body: PIXEL }) : r.abort(); });
  if (who !== "guest") {
    const email = `p${person}@example.test`, made = await ctx.request.post(SITE + "/api/auth/register", { data: { name: "Tester", email, password: "Testpass-12345" } });
    if (!made.ok()) throw new Error("no account: " + made.status());
    if (who === "Pro") { const db = createClient({ url: `file:${tmp}/t.db` }); await db.execute({ sql: "UPDATE users SET tier = 'pro' WHERE email = ?", args: [email] }); db.close(); }
  }
  const page = await ctx.newPage(); page.errors = []; page.on("pageerror", (e) => page.errors.push(e.message));
  await page.goto(SITE); await page.waitForLoadState("load"); await page.waitForTimeout(500); return { ctx, page };
}
const add = (page, file = PHOTO, slot = null) => (slot === null ? page.locator("#upload input[type=file]:not([capture])").first() : page.locator(`#photo-slot-${slot} input[type=file]:not([capture])`)).setInputFiles(file);
const results = (page) => page.locator("#results").innerText();
const analyze = (page) => page.locator("#analyze-photos").click();
const settled = async (page) => { for (let i = 0; i < 100; i++) { const t = await results(page), s = await page.locator('#upload [role=status]').allInnerTexts(); if ((t && !/Analyzing|Loading saved/.test(t)) || (!t && s.some((x) => x && !/Preparing|Identifying|Loading/.test(x)))) { await page.waitForTimeout(150); return t; } await page.waitForTimeout(100); } return "TIMEOUT"; };
const layout = (page) => page.evaluate(() => { const box = document.getElementById("results"), out = []; for (const e of box.querySelectorAll("h2,h4,p,span,button,img,a")) { const r = e.getBoundingClientRect(); if (r.width && !e.closest("[aria-hidden]") && (r.left < -1 || r.right > innerWidth + 1)) out.push(e.tagName + " " + (e.innerText || "").slice(0, 40)); } return { over: document.documentElement.scrollWidth - document.documentElement.clientWidth, out, broken: [...box.querySelectorAll("img")].filter((i) => i.complete && !i.naturalWidth).length }; });
async function look(page, c, name) {
  const t = await results(page);
  for (const m of c.must) check(`${name}: shows ${m}`, m.test(t), t);
  for (const m of [...c.not, EAT, JUNK]) check(`${name}: never ${m}`, !m.test(t), t);
  if (c.strong) check(`${name}: strong warning`, await page.locator("#results").evaluate((e) => /red|amber|yellow|destructive/.test(e.innerHTML)), "no warning colour");
  if (c.noGuide) check(`${name}: no guide link, guide picture or map of the other species`, !(await page.locator('#results a[href*="guide.orangutany.com"], #results img[src*="guide.orangutany.com"], #results a[href*="gbif.org"], #results img[src*="gbif.org"]').count()));
  if (c.id === "clear match" && /opened/.test(name)) check(`${name}: map shown when name and number agree`, await page.locator('#results a[href*="gbif.org"]').count());
  if (c.noPicture) check(`${name}: no empty picture box`, !(await page.locator("#results img").count()));
}

for (const who of ["guest", "Free", "Pro"]) {
  for (const c of cases) {
    const { ctx, page } = await open(who), name = `${who}, ${c.id}`; next = { status: 200, body: c.say, delay: 0 };
    await add(page); await analyze(page); await settled(page); await look(page, c, name);
    const t = await results(page);
    check(`${name}: upgrade button only for Free`, /Upgrade to Pro/.test(t) === (who === "Free" && !/No likely matches|couldn.t see/.test(t)), t);
    // Open every card: the longer panel must keep the same promises
    for (const card of await page.locator("#results h4").all()) await card.click();
    await page.waitForTimeout(200); await look(page, { ...c, must: c.must }, name + ", opened");
    for (const w of [320, 390, 1280]) {
      await page.setViewportSize({ width: w, height: 844 }); await page.waitForTimeout(150); const l = await layout(page);
      check(`${name}: fits ${w}`, l.over <= 1 && !l.out.length && !l.broken, JSON.stringify(l));
      if (shots && who === "Free" && engine === "webkit") { await page.locator("#results").scrollIntoViewIfNeeded(); await page.locator("#results").screenshot({ path: `${shots}/${pics(c.id)}-${w}.png` }); }
    }
    // Saved: the same warnings after a reload
    if (who !== "guest" && !c.unsaved) { check(`${name}: has its own address`, /uploadId=/.test(page.url())); await page.reload(); await settled(page); await look(page, c, name + ", saved"); check(`${name}, saved: is the saved scan`, /Back to Library/.test(await results(page))); }
    if (c.unsaved) check(`${name}: not saved`, !/uploadId=/.test(page.url()), page.url());
    check(`${name}: no page errors`, !page.errors.length, page.errors.join(" | ")); await ctx.close();
  }

  { // The service fails, then works
    const { ctx, page } = await open(who), name = `${who}, failure and retry`; next = { status: 500, body: {}, delay: 0 };
    await add(page); await analyze(page); await settled(page);
    const s = (await page.locator("#upload [role=status]").allInnerTexts()).join(" "); check(`${name}: says something, shows no result`, s.trim() && !(await results(page)), s); check(`${name}: no service name or code shown`, !/kindwise|stack|http|\b50\d\b|\{/i.test(s), s);
    const left = async () => (await (await ctx.request.get(SITE + "/api/quota")).json()).used; if (who !== "guest") check(`${name}: scan not counted`, (await left()) === 0);
    next = { status: 200, body: cases[0].say, delay: 0 }; await analyze(page); await settled(page); check(`${name}: works the second time`, /Fly Agaric/.test(await results(page))); if (who !== "guest") check(`${name}: counted once`, (await left()) === 1); await ctx.close();
  }
  { // A damaged answer is an error, never "no match"
    const { ctx, page } = await open(who), name = `${who}, unreadable answer`; next = { status: 200, body: { result: {} }, delay: 0 };
    await add(page); await analyze(page); await settled(page); const s = (await page.locator("#upload [role=status]").allInnerTexts()).join(" ");
    check(`${name}: asks to try again, never "no match"`, /please try again/i.test(s) && !/No likely matches/.test(await results(page)), s + (await results(page))); await ctx.close();
  }
  { // Photos change while the answer is on its way, and after it came
    const { ctx, page } = await open(who), name = `${who}, late answer`; next = { status: 200, body: cases[1].say, delay: 1800 };
    await add(page); const before = answered, sent = asked; await analyze(page); for (let i = 0; i < 80 && asked === sent; i++) await wait(50);
    await add(page, PHOTO2, 0); for (let i = 0; i < 80 && answered === before; i++) await wait(50); await page.waitForTimeout(700);
    check(`${name}: old answer thrown away after a photo change`, answered > before && !(await results(page)), await results(page));
    next = { status: 200, body: cases[0].say, delay: 0 }; await analyze(page); await settled(page); const t = await results(page); check(`${name}: new answer shown alone`, /Fly Agaric/.test(t) && !/Death Cap/.test(t), t);
    await add(page, PHOTO, 1); await page.waitForTimeout(200); check(`${name}: result leaves when a photo is added`, !(await results(page)), await results(page)); check(`${name}: old address gone`, !/uploadId=/.test(page.url()), page.url());
    if (who !== "guest") { // Open a saved scan while a new one is still running
      next = { status: 200, body: cases[1].say, delay: 1800 }; const b2 = answered, s2 = asked; await analyze(page); for (let i = 0; i < 80 && asked === s2; i++) await wait(50);
      await page.locator("#library tr", { hasText: "Fly Agaric" }).getByRole("button", { name: /View/ }).first().click(); for (let i = 0; i < 80 && answered === b2; i++) await wait(50); await page.waitForTimeout(900);
      const r = await results(page); check(`${name}: saved scan stays when the other answer arrives`, /Back to Library/.test(r) && /Fly Agaric/.test(r) && !/Death Cap/.test(r), r);
    }
    check(`${name}: no page errors`, !page.errors.length, page.errors.join(" | ")); await ctx.close();
  }
}
await browser.close(); srv.kill(); stub.close(); front.close(); front.closeAllConnections?.();
const stopped = fs.existsSync(tmp + "/stopped.txt") ? [...new Set(fs.readFileSync(tmp + "/stopped.txt", "utf8").trim().split("\n"))] : [];
console.log(`${engine}: ${pass} passed, ${fails.length} failed. Stand-in calls ${asked}, real ID calls 0. Outside connections stopped: page ${[...outside].join(", ") || "none"}; server ${stopped.join(", ") || "none"}`);
if (/TypeError|ReferenceError/.test(log)) console.log("SERVER LOG", log.match(/.*(TypeError|ReferenceError).*/g).slice(0, 5));
fs.rmSync(tmp, { recursive: true, force: true }); process.exit(fails.length ? 1 : 0);
