// The unconfirmed_calls column is added to an existing (old-schema) database without losing data,
// starting again changes nothing, and a real database error is reported instead of being swallowed.
import { createClient } from "@libsql/client";
import { createIsolatedApp, freePort } from "./lib/isolated-app.mjs";

const out = []; const check = (name, ok, detail = "") => out.push(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  (" + detail + ")" : ""}`);
const OLD = `CREATE TABLE kindwise_usage (day TEXT NOT NULL, tier TEXT NOT NULL, scans INTEGER NOT NULL DEFAULT 0, calls INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, tier))`;
const withDb = async (iso, fn) => { const db = createClient({ url: iso.dbUrl }); try { return await fn(db); } finally { db.close(); } };
const columns = (db) => db.execute("PRAGMA table_info(kindwise_usage)").then((r) => r.rows.map((x) => `${x.name}:${x.type}:${x.notnull}:${x.dflt_value}`));
const rows = (db) => db.execute("SELECT * FROM kindwise_usage ORDER BY day, tier").then((r) => r.rows.map((x) => ({ ...x })));

{ const iso = createIsolatedApp();
  try {
    await withDb(iso, async (db) => { await db.execute(OLD);
      await db.execute("INSERT INTO kindwise_usage (day, tier, scans, calls) VALUES ('2026-12-01','anonymous',7,9), ('2026-12-01','free',3,5), ('2026-12-02','pro',2,4)"); });
    const first = await iso.start({}, await freePort()); await first.stop();
    const a = await withDb(iso, async (db) => ({ c: await columns(db), r: await rows(db) }));
    check("old database: server starts and is ready", first.ping.dbReady === true && !first.ping.dbError);
    check("old database: column added once, integer, required, default 0", a.c.filter((x) => x === "unconfirmed_calls:INTEGER:1:0").length === 1 && a.c.length === 5, a.c.join(" "));
    const want = [["2026-12-01", "anonymous", 7, 9], ["2026-12-01", "free", 3, 5], ["2026-12-02", "pro", 2, 4]];
    check("old database: every existing row kept exactly, new column 0", JSON.stringify(a.r.map((x) => [x.day, x.tier, Number(x.scans), Number(x.calls), Number(x.unconfirmed_calls)])) === JSON.stringify(want.map((w) => [...w, 0])), JSON.stringify(a.r));
    await withDb(iso, (db) => db.execute("UPDATE kindwise_usage SET unconfirmed_calls = 6 WHERE tier = 'free'"));
    const before = await withDb(iso, async (db) => JSON.stringify([await columns(db), await rows(db)]));
    const second = await iso.start({}, await freePort()); await second.stop();
    const after = await withDb(iso, async (db) => JSON.stringify([await columns(db), await rows(db)]));
    check("second start: ready, schema and data unchanged (including new counts)", second.ping.dbReady === true && before === after);
    iso.checkIsolation(check);
  } finally { iso.cleanup(); } }

{ const iso = createIsolatedApp();
  try {
    // A view with this name makes ALTER TABLE fail for a reason that is not "column already exists".
    await withDb(iso, async (db) => { await db.execute(OLD.replace("kindwise_usage", "usage_base")); await db.execute("CREATE VIEW kindwise_usage AS SELECT * FROM usage_base"); });
    const app = await iso.start({}, await freePort());
    const readyz = await fetch(`${app.base}/readyz`).then((r) => r.json()); await app.stop();
    check("real database error: not ready, and the error names the failed column", app.ping.dbReady === false && /kindwise_usage\.unconfirmed_calls/.test(app.ping.dbError || ""), app.ping.dbError);
    check("real database error: readiness check and log report it too", readyz.checks.databaseReady === false && /DB initialization failed/.test(app.log));
  } finally { iso.cleanup(); } }

console.log(out.join("\n")); const f = out.filter((x) => x.startsWith("FAIL")).length; console.log(`\n${out.length - f}/${out.length} PASS`); process.exit(f ? 1 : 0);
