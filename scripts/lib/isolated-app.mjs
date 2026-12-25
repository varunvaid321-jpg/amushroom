// Runs the real server.js in a throwaway source tree that has no .env, with a clean environment,
// its own database and no way to reach anything but this machine. Used by the scripts/test-*.mjs files.
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const GUARD = fileURLToPath(new URL("./net-guard.cjs", import.meta.url));
export const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));
// Only what server.js needs. An allowlist, so a .env or backup in the checkout is never copied.
const TREE = ["server.js", "src", "package.json", "species-lookup.json", "species-gbif.json", "species-aliases.json", "mushroom-stories.json", "design/tokens", "public"];
const isEnvFile = (name) => /^\.env(\.|$)/.test(name);

export function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer(); s.once("error", reject);
    s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

export function createIsolatedApp(sourceRoot = REPO_ROOT) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "amushroom-test-"));
  const tree = path.join(dir, "app");
  fs.mkdirSync(tree);
  for (const item of TREE) {
    const from = path.join(sourceRoot, item);
    if (fs.existsSync(from)) fs.cpSync(from, path.join(tree, item), { recursive: true, filter: (p) => !isEnvFile(path.basename(p)) });
  }
  fs.symlinkSync(path.join(sourceRoot, "node_modules"), path.join(tree, "node_modules"));
  const envFiles = fs.readdirSync(tree, { recursive: true }).filter((p) => !p.startsWith("node_modules") && isEnvFile(path.basename(p)));
  if (envFiles.length) throw new Error(`isolated tree contains env files: ${envFiles}`);

  const dbFile = path.join(dir, "test.db");
  const report = path.join(dir, "net.jsonl");
  fs.writeFileSync(report, "");
  const entries = () => fs.readFileSync(report, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  let given = [];

  return {
    dir, tree, dbFile, dbUrl: `file:${dbFile}`, entries,
    async start(extraEnv, port) {
      const env = { PATH: process.env.PATH, HOME: dir, NODE_ENV: "test", HOST: "127.0.0.1", PORT: String(port),
        TURSO_DATABASE_URL: `file:${dbFile}`, TURSO_AUTH_TOKEN: "", TEST_NET_REPORT: report, ...extraEnv };
      given = Object.keys(env);
      const child = spawn(process.execPath, ["--require", GUARD, "server.js"], { cwd: tree, env, stdio: ["ignore", "pipe", "pipe"] });
      const app = { base: `http://127.0.0.1:${port}`, log: "", async stop() { if (child.exitCode === null && child.signalCode === null) { child.kill(); await once(child, "exit"); } } };
      child.stdout.on("data", (d) => { app.log += d; }); child.stderr.on("data", (d) => { app.log += d; });
      for (let i = 0; i < 100; i++) {
        if (child.exitCode !== null) throw new Error(`server exited early:\n${app.log}`);
        try { const p = await fetch(`${app.base}/api/ping`).then((r) => r.json()); if (p.dbReady || p.dbError) { app.ping = p; return app; } } catch { /* not up yet */ }
        await new Promise((r) => setTimeout(r, 100));
      }
      await app.stop(); throw new Error(`server did not start:\n${app.log}`);
    },
    // Call after the server has stopped, so late background lookups are included.
    checkIsolation(check) {
      const seen = entries();
      const blocked = seen.filter((e) => e.type === "blocked");
      check("no call left this machine (non-loopback attempts: none)", blocked.length === 0, JSON.stringify(blocked));
      const envs = seen.filter((e) => e.type === "env");
      const extra = envs.flatMap((e) => e.keys).filter((k) => !given.includes(k) && k !== "__CF_USER_TEXT_ENCODING");
      check("server saw only the variables the test gave it (no .env loaded)", envs.length > 0 && extra.length === 0, extra.join(","));
    },
    cleanup() { fs.rmSync(dir, { recursive: true, force: true }); }
  };
}
