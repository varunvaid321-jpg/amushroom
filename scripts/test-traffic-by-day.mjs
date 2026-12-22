// Page views are counted per Toronto day, without bots or internal visits; the chart never runs past today.
// Uses a throwaway database file. Usage: node scripts/test-traffic-by-day.mjs
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { trafficSeries, reportToday, addDays } from "../frontend/lib/traffic-series.ts";

const dir = mkdtempSync(join(tmpdir(), "traffic-"));
process.env.TURSO_DATABASE_URL = `file:${join(dir, "t.db")}`;
delete process.env.TURSO_AUTH_TOKEN;
const require = createRequire(import.meta.url);
const db = require("../src/db.js");
const { createClient } = require("@libsql/client");
let ok = 0, bad = 0;
const is = (name, got, want) => { const p = JSON.stringify(got) === JSON.stringify(want); p ? ok++ : bad++; console.log(`${p ? "PASS" : "FAIL"} ${name}${p ? "" : ` got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };

is("7 PM Toronto stays on the same day", db.torontoDay("2026-12-22T00:30:00.000Z"), "2026-12-21");
is("11:59 PM Toronto (winter)", db.torontoDay("2026-12-22T04:59:59.000Z"), "2026-12-21");
is("midnight Toronto (winter)", db.torontoDay("2026-12-22T05:00:00.000Z"), "2026-12-22");
is("midnight Toronto (summer)", db.torontoDay("2026-07-02T04:00:00.000Z"), "2026-07-02");
is("space-separated time", db.torontoDay("2026-12-22 04:10:00"), "2026-12-21");

await db.dbReady; await db.getPageViewsByDay(30);
const c = createClient({ url: process.env.TURSO_DATABASE_URL });
const add = (at, ua = "Mozilla/5.0 Safari", ip = "203.0.113.1", event = "page_view") => c.execute({ sql: "INSERT INTO analytics_events (event, metadata, ip, user_agent, created_at) VALUES (?,?,?,?,?)", args: [event, "{}", ip, ua, at] });
const nowIso = new Date().toISOString();
const today = db.torontoDay(nowIso);
const yesterday = addDays(today, -1);
await add(nowIso); await add(nowIso, "Googlebot/2.1"); await add(nowIso, "Mozilla/5.0 Safari", "198.51.100.9"); await add(nowIso, "Mozilla/5.0 Safari", "203.0.113.1", "scan");
await c.execute("INSERT INTO internal_ips (ip, first_seen) VALUES ('198.51.100.9', datetime('now'))");
const noon = `${yesterday}T17:00:00.000Z`; await add(noon); await add(noon);
is("counts per day; bot, internal and scan left out", await db.getPageViewsByDay(30), [{ day: yesterday, count: 2 }, { day: today, count: 1 }]);

const live = [{ day: "2026-12-19", count: 39 }, { day: "2026-12-20", count: 25 }, { day: "2026-12-21", count: 12 }];
const s = trafficSeries(live, 30, "2026-12-22");
is("chart starts at the first recorded day and ends today", s.series.map((d) => [d.day, d.count]), [["2026-12-19", 39], ["2026-12-20", 25], ["2026-12-21", 12], ["2026-12-22", 0]]);
is("total", s.total, 76);
is("no weekly change without two weeks of data", s.weekChange, null);
is("future days are dropped", trafficSeries([...live, { day: "2026-12-23", count: 4 }], 30, "2026-12-22").series.at(-1).day, "2026-12-22");
is("weekly change with two full weeks", trafficSeries(Array.from({ length: 14 }, (_, i) => ({ day: addDays("2026-12-22", -i), count: i < 7 ? 20 : 10 })), 30, "2026-12-22").weekChange, 100);
is("never more than 30 days", trafficSeries(Array.from({ length: 90 }, (_, i) => ({ day: addDays("2026-12-22", -i), count: 1 })), 30, "2026-12-22").series.length, 30);
is("empty data", trafficSeries([], 30, "2026-12-22").series.length, 0);
is("today at 9 PM Toronto", reportToday(new Date("2026-12-23T02:00:00Z")), "2026-12-22");
is("day step across the clock change", [addDays("2026-03-07", 1), addDays("2026-03-08", 1), addDays("2026-10-31", 1), addDays("2026-11-01", 1)], ["2026-03-08", "2026-03-09", "2026-11-01", "2026-11-02"]);
c.close(); rmSync(dir, { recursive: true, force: true });
console.log(`${ok}/${ok + bad} pass`); process.exit(bad ? 1 : 0);
