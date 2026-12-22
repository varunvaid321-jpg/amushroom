// Daily page-view series for the admin chart. Days are Toronto calendar days, matching the server.
// count = known browsers, other = unrecognised or empty browser names, bots = known bots.
export interface DailyCount { day: string; count: number; other?: number; bots?: number }

export const REPORT_TIME_ZONE = "America/Toronto";

export function reportToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: REPORT_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function dayLabel(day: string, weekday = false): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, { timeZone: "UTC", month: "short", day: "numeric", ...(weekday ? { weekday: "short" } : {}) });
}

/**
 * Up to `days` days ending today. Starts at the first recorded day: earlier days have no data, which is not zero visits.
 * `recent` is the last 7 calendar days of that series, today included. `weekChange` compares full days only:
 * the 7 days before today with the 7 before those.
 */
export function trafficSeries(data: DailyCount[], days = 30, today = reportToday()) {
  const byDay = new Map(data.filter((d) => d.day <= today).map((d) => [d.day, d]));
  const firstRecorded = [...byDay.keys()].sort()[0] ?? null;
  const series: Required<DailyCount>[] = [];
  if (firstRecorded) {
    const windowStart = addDays(today, -(days - 1));
    for (let d = firstRecorded > windowStart ? firstRecorded : windowStart; d <= today; d = addDays(d, 1)) {
      const r = byDay.get(d);
      series.push({ day: d, count: r?.count ?? 0, other: r?.other ?? 0, bots: r?.bots ?? 0 });
    }
  }
  const sum = (key: "count" | "other" | "bots", list = series) => list.reduce((s, d) => s + d[key], 0);
  const between = (from: number, to: number) => sum("count", series.filter((d) => d.day >= addDays(today, -from) && d.day <= addDays(today, -to)));
  const last7Full = between(7, 1);
  const prev7Full = between(14, 8);
  // The first recorded day may have started partway through, so it must come before the 14 days compared.
  const comparable = firstRecorded !== null && firstRecorded < addDays(today, -14) && prev7Full > 0;
  return {
    today, firstRecorded, series, recent: series.slice(-7), total: sum("count"), other: sum("other"), bots: sum("bots"),
    last7Full, prev7Full, weekChange: comparable ? Math.round(((last7Full - prev7Full) / prev7Full) * 100) : null,
  };
}
