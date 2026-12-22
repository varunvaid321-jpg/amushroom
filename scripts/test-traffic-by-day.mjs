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
await add(nowIso); await add(nowIso, "Googlebot/2.1"); await add(nowIso, "SomeReader/1.0"); await add(nowIso, ""); await add(nowIso, "Mozilla/5.0 Safari", "198.51.100.9"); await add(nowIso, "Mozilla/5.0 Safari", "203.0.113.1", "scan");
await c.execute("INSERT INTO internal_ips (ip, first_seen) VALUES ('198.51.100.9', datetime('now'))");
const noon = `${yesterday}T17:00:00.000Z`; await add(noon); await add(noon);
is("browser, other, empty and bot counted apart; internal and scan left out", await db.getPageViewsByDay(30), [{ day: yesterday, count: 2, other: 0, bots: 0 }, { day: today, count: 1, other: 2, bots: 1 }]);

// Fixed clocks around both clock changes: exactly N calendar days, none early, dropped or in the future.
const span = async (label, now, days, first, last) => {
  await c.execute("DELETE FROM analytics_events");
  for (let t = Date.parse(now) - (days + 3) * 864e5; t <= Date.parse(now) + 2 * 864e5; t += 36e5) await add(new Date(t).toISOString());
  const got = (await db.getPageViewsByDay(days, new Date(now))).map((d) => d.day);
  is(label, [got[0], got.at(-1), got.length], [first, last, days]);
};
await span("spring change, 00:30 Toronto", "2026-03-09T04:30:00Z", 7, "2026-03-03", "2026-03-09");
await span("autumn change, 23:30 Toronto", "2026-11-02T04:30:00Z", 7, "2026-10-26", "2026-11-01");
await span("one minute before midnight", "2026-12-22T04:59:00Z", 7, "2026-12-15", "2026-12-21");
await span("at midnight", "2026-12-22T05:00:00Z", 7, "2026-12-16", "2026-12-22");

const live = [{ day: "2026-12-19", count: 39 }, { day: "2026-12-20", count: 25 }, { day: "2026-12-21", count: 12 }];
const s = trafficSeries(live, 30, "2026-12-22");
is("chart starts at the first recorded day and ends today", s.series.map((d) => [d.day, d.count]), [["2026-12-19", 39], ["2026-12-20", 25], ["2026-12-21", 12], ["2026-12-22", 0]]);
is("total", s.total, 76);
is("no weekly change without two weeks of data", s.weekChange, null);
is("future days are dropped", trafficSeries([...live, { day: "2026-12-23", count: 4 }], 30, "2026-12-22").series.at(-1).day, "2026-12-22");
const T = "2026-12-22", back = (n, f) => Array.from({ length: n }, (_, i) => ({ day: addDays(T, -i), count: f(i) }));
is("weekly change uses full days; today is ignored", [0, 999].map((t) => trafficSeries(back(16, (i) => (i === 0 ? t : i <= 7 ? 20 : 10)), 30, T).weekChange), [100, 100]);
is("no weekly change when the first of the 14 days may be partial", trafficSeries(back(15, () => 10), 30, T).weekChange, null);
is("no weekly change when the earlier week is zero", trafficSeries(back(20, (i) => (i <= 7 ? 5 : 0)), 30, T).weekChange, null);
is("last 7 are calendar days, gaps included", trafficSeries([{ day: "2026-12-10", count: 1 }, { day: "2026-12-20", count: 4 }], 30, T).recent.map((d) => d.count), [0, 0, 0, 0, 4, 0, 0]);
is("a day with only unknown or bot views is recorded", (({ total, other, bots, series }) => [total, other, bots, series.length])(trafficSeries([{ day: "2026-12-21", count: 0, other: 3, bots: 2 }], 30, T)), [0, 3, 2, 2]);
is("never more than 30 days", trafficSeries(Array.from({ length: 90 }, (_, i) => ({ day: addDays("2026-12-22", -i), count: 1 })), 30, "2026-12-22").series.length, 30);
is("empty data", trafficSeries([], 30, "2026-12-22").series.length, 0);
is("today at 9 PM Toronto", reportToday(new Date("2026-12-23T02:00:00Z")), "2026-12-22");
is("day step across the clock change", [addDays("2026-03-07", 1), addDays("2026-03-08", 1), addDays("2026-10-31", 1), addDays("2026-11-01", 1)], ["2026-03-08", "2026-03-09", "2026-11-01", "2026-11-02"]);
// Bot or human label on Recent Activity.
await c.execute("DELETE FROM analytics_events");
const CH = "Mozilla/5.0 (Macintosh) Chrome/145.0.0.0 Safari/537.36", ago = (m) => new Date(Date.now() - m * 6e4).toISOString();
for (let i = 0; i < 6; i++) await add(ago(30 + i), CH, `192.0.2.${i}`, "guide_view");
await add(ago(1), CH, "192.0.2.77", "guide_view");
for (let i = 0; i < 4; i++) await add(ago(40 + i), CH, `198.18.0.${i}`, "guide_view");
for (let i = 0; i < 6; i++) await add(ago(60 + i * 11), CH, `198.19.0.${i}`, "guide_view");
for (let i = 0; i < 9; i++) await add(ago(45), CH, "203.0.113.50", "guide_view");
await add(ago(2), CH, "192.0.2.3", "scan"); await add(ago(2), "Googlebot/2.1", "192.0.2.90", "guide_view"); await add(ago(2), "", "192.0.2.91", "guide_view"); await add(ago(2), "Mozilla/5.0 (iPhone) Safari/604.1", "192.0.2.92", "guide_view");
await c.execute({ sql: "INSERT INTO analytics_events (event, user_id, metadata, ip, user_agent, created_at) VALUES ('guide_view', 77, '{}', '192.0.2.4', ?, ?)", args: [CH, ago(3)] });
const shown = await db.getRecentEvents(200);
const kinds = (f) => [...new Set(shown.filter(f).map((e) => `${e.visitor}${e.burst ? "+burst" : ""}`))];
is("visits inside the burst", kinds((e) => /^192\.0\.2\.[0-5]$/.test(e.ip) && e.user_agent === CH && e.event === "guide_view" && e.user_id === null), ["browser+burst"]);
is("a later visit from that browser and network is not marked", kinds((e) => e.ip === "192.0.2.77"), ["browser"]);
is("fewer than 5 addresses is not a burst", kinds((e) => e.ip.startsWith("198.18.")), ["browser"]);
is("spread over an hour is not a burst", kinds((e) => e.ip.startsWith("198.19.")), ["browser"]);
is("one reader opening many pages is not a burst", kinds((e) => e.ip === "203.0.113.50"), ["browser"]);
is("a scan is never marked", kinds((e) => e.event === "scan"), ["browser"]);
is("says it is a bot / no browser name / another browser on that network / signed in", [kinds((e) => e.ip === "192.0.2.90"), kinds((e) => e.ip === "192.0.2.91"), kinds((e) => e.ip === "192.0.2.92"), kinds((e) => e.user_id === 77)].flat(), ["bot", "unknown", "browser", "signed_in"]);
is("only the newest event asked for", [(await db.getRecentEvents(1))[0]].map((e) => [e.visitor, e.burst])[0], ["browser", false]);
const at = (id, ip, m) => ({ id, ip, user_agent: CH, created_at: ago(m) }), marked = (v) => [...db.findBursts(v)].sort((a, b) => a - b);
is("IPv6: one phone changing its own address is one visitor", marked([0, 1, 2, 3, 4, 5].map((i) => at(i, `2001:db8:1:2::${i + 1}`, i))), []);
is("IPv6: five homes on one network, however the address is written", marked(["2001:db8:1:1::1", "2001:0DB8:1:2:0:0:0:1", "2001:db8:1:3::", "2001:db8:1:4::9", "2001:db8:1:5::1"].map((ip, i) => at(i, ip, i))), [0, 1, 2, 3, 4]);
is("IPv4 written as IPv6 is the same address", marked(["192.0.2.1", "::ffff:192.0.2.1", "192.0.2.2", "192.0.2.3", "192.0.2.4"].map((ip, i) => at(i, ip, i))), []);
is("a repeated address does not count twice; overlapping windows all count", [marked([1, 1, 1, 2, 3, 4].map((n, i) => at(i, `192.0.2.${n}`, i))), marked([1, 2, 3, 4, 5, 6, 7].map((n, i) => at(i, `192.0.2.${n}`, i * 2)))], [[], [0, 1, 2, 3, 4, 5, 6]]);
is("only the visits inside the window are marked", marked([...[1, 2, 3, 4, 5].map((n) => at(n, `192.0.2.${n}`, 100 + n)), at(8, "192.0.2.8", 80), at(9, "192.0.2.9", 200)]), [1, 2, 3, 4, 5]);
is("unreadable address is ignored", marked([null, "", "unknown", "1.2.3", "::", "zz::1"].map((ip, i) => at(i, ip, i))), []);
is("impossible addresses are ignored", marked(["999.999.999.999", "1:2:3:4:5:6:7:8:9", "1::2::3", "12345::1", "300.1.1.1"].flatMap((ip) => [ip, ip + "1", ip + "2", ip + "3", ip + "4"]).map((ip, i) => at(i, ip, 1))).filter((i) => i < 0), []);
is("five different impossible addresses are not a burst", marked([1, 2, 3, 4, 5].map((n) => at(n, `999.999.999.${990 + n}`, n))), []);
is("a visit with an unreadable time is skipped, the rest still marked", marked([{ ...at(9, "192.0.2.9", 0), created_at: "not a time" }, ...[1, 2, 3, 4, 5].map((n) => at(n, `192.0.2.${n}`, n))]), [1, 2, 3, 4, 5]);
const t0 = Date.now(); db.findBursts(Array.from({ length: 5000 }, (_, i) => at(i, `192.0.${i % 200}.${i % 250}`, i / 600))); is("5,000 visits in one burst stay quick (under half a second)", Date.now() - t0 < 500, true);
c.close(); rmSync(dir, { recursive: true, force: true });
console.log(`${ok}/${ok + bad} pass`); process.exit(bad ? 1 : 0);
