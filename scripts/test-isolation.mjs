// Proves the test harness itself: a checkout with a .env in it is safe to test from, and the
// network guard really does refuse and record calls to other machines.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createIsolatedApp, freePort, REPO_ROOT } from "./lib/isolated-app.mjs";

const out = []; const check = (name, ok, detail = "") => out.push(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  (" + detail + ")" : ""}`);
const fake = fs.mkdtempSync(path.join(os.tmpdir(), "amushroom-fakecheckout-"));
for (const f of ["server.js", "src", "package.json", "design"]) fs.cpSync(path.join(REPO_ROOT, f), path.join(fake, f), { recursive: true });
fs.symlinkSync(path.join(REPO_ROOT, "node_modules"), path.join(fake, "node_modules"));
fs.writeFileSync(path.join(fake, ".env"), "CANARY_FROM_DOTENV=1\nRESEND_API_KEY=canary-not-a-key\n");
fs.writeFileSync(path.join(fake, "src", ".env.local"), "CANARY_FROM_DOTENV=1\n");
const iso = createIsolatedApp(fake);
try {
  check("a .env in the checkout is not copied", !fs.existsSync(path.join(iso.tree, ".env")) && !fs.existsSync(path.join(iso.tree, "src", ".env.local")));
  const app = await iso.start({}, await freePort()); await app.stop();
  iso.checkIsolation(check);

  // Control: running straight from that checkout WOULD load the .env, and the env check catches it.
  const guard = fileURLToPath(new URL("./lib/net-guard.cjs", import.meta.url));
  const report = path.join(iso.dir, "control.jsonl");
  const run = (args, cwd) => spawnSync(process.execPath, ["--require", guard, ...args], { cwd, timeout: 3000, encoding: "utf8",
    env: { PATH: process.env.PATH, HOME: iso.dir, HOST: "127.0.0.1", PORT: "0", TURSO_DATABASE_URL: `file:${path.join(iso.dir, "control.db")}`, TEST_NET_REPORT: report } });
  run(["server.js"], fake);
  check("control: running in the checkout itself would have loaded the .env", /CANARY_FROM_DOTENV/.test(fs.readFileSync(report, "utf8")));

  // Control: the guard refuses real outbound attempts by every route (reserved test names and addresses).
  fs.writeFileSync(report, "");
  const probe = `(async()=>{const r=[];
    await fetch("https://guard-test.invalid/").catch(e=>r.push(/net-guard/.test(e.message)));
    try{require("node:net").connect(443,"192.0.2.1")}catch(e){r.push(/net-guard/.test(e.message))}
    try{require("node:https").get("https://guard-test.invalid/").on("error",()=>{})}catch(e){r.push(/net-guard/.test(e.message))}
    try{require("node:dns").lookup("guard-test.invalid",()=>{})}catch(e){r.push(/net-guard/.test(e.message))}
    console.log(JSON.stringify(r))})()`;
  const p = run(["-e", probe], iso.dir);
  const blocked = fs.readFileSync(report, "utf8").split("\n").filter((l) => l.includes('"blocked"')).length;
  check("control: fetch, socket, https and dns to another machine are all refused and recorded", p.stdout.trim() === "[true,true,true,true]" && blocked === 4, `${p.stdout.trim()} recorded=${blocked} ${p.stderr.slice(0, 200)}`);
} finally { iso.cleanup(); fs.rmSync(fake, { recursive: true, force: true }); }
console.log(out.join("\n")); const f = out.filter((x) => x.startsWith("FAIL")).length; console.log(`\n${out.length - f}/${out.length} PASS`); process.exit(f ? 1 : 0);
