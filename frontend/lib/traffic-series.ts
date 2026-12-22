// Daily page-view series for the admin chart. Days are Toronto calendar days, matching the server.
export interface DailyCount { day: string; count: number }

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

/** Up to `days` days ending today. Starts at the first recorded day: earlier days have no data, which is not zero visits. */
export function trafficSeries(data: DailyCount[], days = 30, today = reportToday()) {
  const counts = new Map(data.map((d) => [d.day, d.count]));
  const recorded = data.map((d) => d.day).filter((d) => d <= today).sort();
  const firstRecorded = recorded[0] ?? null;
  const series: DailyCount[] = [];
  if (firstRecorded) {
    const windowStart = addDays(today, -(days - 1));
    for (let d = firstRecorded > windowStart ? firstRecorded : windowStart; d <= today; d = addDays(d, 1)) {
      series.push({ day: d, count: counts.get(d) ?? 0 });
    }
  }
  const sum = (from: number, to: number) => {
    let s = 0;
    for (let i = from; i <= to; i++) s += counts.get(addDays(today, -i)) ?? 0;
    return s;
  };
  const last7 = sum(0, 6);
  const prev7 = sum(7, 13);
  // A weekly change needs a full earlier week on record.
  const comparable = firstRecorded !== null && firstRecorded <= addDays(today, -13) && prev7 > 0;
  return { today, firstRecorded, series, total: series.reduce((s, d) => s + d.count, 0), last7, prev7, weekChange: comparable ? Math.round(((last7 - prev7) / prev7) * 100) : null };
}
