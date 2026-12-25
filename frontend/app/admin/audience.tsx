"use client";

// The admin page's visitor report. Real people come first; every bot is kept in one section at the end.
import { useCallback, useEffect, useRef, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";

interface Place { country: string | null; city: string | null; lat: number | null; lon: number | null; people: number }
interface Count { name: string; people: number; uses: number }
interface Slot { day: string; people: number; scanners: number; bots: number }
interface Step { kind: string; title: string }
interface ScanRow { at: string; who: string | null; country: string | null; city: string | null; species: string | null; confidence: number | null }
interface Visit { at: string; minutes: number; country: string | null; city: string | null; device: string; who: string | null; source: string | null; scans: number; steps: Step[]; more: number }
interface Audience {
  span: number; today: string; step: "day" | "month"; firstRecorded: string | null; comparable: boolean; complete: boolean; readFrom: string | null; unknown: number;
  days: Slot[]; people: { now: number; before: number; today: number; returning: number; pageViews: number; signedIn: number };
  scan: { scans: number; people: number; signedIn: number; anonymous: number; list: ScanRow[] };
  places: Place[]; kinds: Count[]; pages: { kind: string; title: string; people: number; uses: number }[]; actions: Count[];
  sources: Count[]; sourceDays: { day: string; name: string; people: number }[]; countryDays: { day: string; name: string; people: number }[];
  devices: { name: string; people: number }[]; visits: Visit[];
  bots: { events: number; addresses: number; kinds: { kind: string; events: number; addresses: number; top: { name: string; n: number }[] }[]; places: { country: string; city: string | null; events: number }[]; pages: { kind: string; title: string; events: number }[] };
}

const PERIODS = [{ days: 1, label: "Today", words: "today" }, { days: 7, label: "Week", words: "in the last 7 full days" }, { days: 30, label: "Month", words: "in the last 30 full days" }, { days: 365, label: "Year", words: "in the last 12 months" }];
const num = (n: number) => n.toLocaleString("en-CA");
const plural = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;
const regions = new Intl.DisplayNames(["en"], { type: "region" });
function countryName(code: string | null): string {
  if (!code || code === "?") return "Unknown place";
  try { return /^[A-Z]{2}$/.test(code) ? regions.of(code) ?? code : code; } catch { return code; }
}
const placeName = (p: { country: string | null; city: string | null }) => (p.city && p.city !== countryName(p.country) ? `${p.city}, ${countryName(p.country)}` : countryName(p.country));
const slotLabel = (day: string, step: "day" | "month") => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-CA", { timeZone: "UTC", month: "short", ...(step === "day" ? { day: "numeric" } : {}) });
const when = (iso: string) => new Date(iso).toLocaleString("en-CA", { timeZone: "America/Toronto", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function Panel({ id, title, note, children }: { id: string; title: string; note?: string; children: React.ReactNode }) {
  return (
    <Card className="min-w-0 border-border/40 bg-card py-0" data-panel={id}>
      <CardContent className="p-4 sm:p-6">
        <h3 className="text-base font-semibold text-foreground">{title}</h3>
        {note && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{note}</p>}
        <div className="mt-4">{children}</div>
      </CardContent>
    </Card>
  );
}
const Empty = ({ children }: { children: React.ReactNode }) => <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>;

function Pills<T extends string | number>({ label, options, value, onPick }: { label: string; options: { value: T; label: string }[]; value: T; onPick: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onPick(o.value)}
          className={`min-h-9 rounded-full border px-3.5 text-sm ${o.value === value ? "border-primary bg-primary/15 font-medium text-primary" : "border-border/40 text-muted-foreground hover:text-foreground"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: number; note: string }) {
  return (
    <div className="rounded-xl border border-border/30 bg-muted/10 p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-semibold text-foreground">{num(value)}</p>
      <p className="mt-1 text-xs leading-snug text-muted-foreground">{note}</p>
    </div>
  );
}

function Bars({ items, unit, bot }: { items: { name: string; value: number; note?: string }[]; unit: [string, string]; bot?: boolean }) {
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <ul className="space-y-3">
      {items.map((i) => (
        <li key={i.name}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 break-words text-foreground/90">{i.name}</span>
            <span className="shrink-0 tabular-nums text-foreground">{plural(i.value, ...unit)}</span>
          </div>
          <div className="mt-1.5 h-1.5 rounded-full bg-muted/40"><div className={`h-full rounded-full ${bot ? "bg-zinc-400" : "bg-primary"}`} style={{ width: `${Math.max(2, (i.value / max) * 100)}%` }} /></div>
          {i.note && <p className="mt-1 break-words text-xs text-muted-foreground">{i.note}</p>}
        </li>
      ))}
    </ul>
  );
}

// One column per finished day, or per month (the last month is still counting and is drawn lighter). Drawn at real pixel size and always fits the screen.
function Columns({ slots, field, step, words, bot }: { slots: Slot[]; field: "people" | "bots"; step: "day" | "month"; words: [string, string]; bot?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(320);
  const [pick, setPick] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 190, base = H - 24, peak = 26;
  const max = Math.max(...slots.map((s) => s[field]), 1);
  const slotW = w / slots.length, barW = Math.min(28, Math.max(3, slotW - 3));
  const biggest = slots.findIndex((s) => s[field] === max);
  const everyNumber = slotW >= String(max).length * 7 + 8;
  const labelEvery = Math.max(1, Math.ceil(68 / slotW)); // the last date is kept inside the edge, so it can sit left of its bar
  const now = slots.length - 1;
  const chosen = pick === null ? null : slots[pick];
  const name = (s: Slot, i: number) => (i === now && step === "month" ? `${slotLabel(s.day, step)} so far` : slotLabel(s.day, step));
  const move = (e: React.PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); setPick(Math.min(now, Math.max(0, Math.floor((e.clientX - r.left) / slotW)))); };
  return (
    <div ref={box}>
      <p className="min-h-5 text-sm text-muted-foreground" aria-live="polite">
        {chosen ? <><span className="font-medium text-foreground">{plural(chosen[field], ...words)}</span> · {name(chosen, pick!)}{field === "people" && chosen.scanners > 0 && ` · ${num(chosen.scanners)} scanned`}</> : step === "day" ? "Touch a bar to see that day." : "Touch a bar to see that month."}
      </p>
      <svg width={w} height={H} className="mt-2 block touch-pan-y" role="img" data-chart={field} onPointerMove={move} onPointerDown={move} onPointerLeave={(e) => { if (e.pointerType === "mouse") setPick(null); }}
        aria-label={slots.map((s, i) => `${name(s, i)}: ${s[field]}`).join(", ")}>
        <line x1={0} x2={w} y1={base + 0.5} y2={base + 0.5} className="stroke-border/50" />
        {slots.map((s, i) => {
          const h = s[field] ? Math.max(3, (s[field] / max) * (base - peak)) : 0, x = i * slotW + (slotW - barW) / 2, r = Math.min(4, barW / 2, h);
          const atEnd = i === now, showDay = (now - i) % labelEvery === 0 && (atEnd || i * slotW + slotW / 2 > 26);
          return (
            <g key={s.day}>
              {h > 0 && <path d={`M${x},${base} v${-(h - r)} q0,${-r} ${r},${-r} h${barW - 2 * r} q${r},0 ${r},${r} v${h - r} Z`} className={`${bot ? "fill-zinc-400" : "fill-primary"} ${pick === null || pick === i ? "" : "opacity-40"} ${atEnd && step === "month" && pick === null ? "opacity-60" : ""}`} />}
              {h > 0 && (everyNumber || i === biggest || atEnd) && <text data-count={s[field]} x={Math.min(w - 5 - num(s[field]).length * 4, Math.max(5 + num(s[field]).length * 4, x + barW / 2))} y={base - h - 7} textAnchor="middle" className="fill-foreground text-[12px]">{num(s[field])}</text>}
              {showDay && <text x={Math.min(w - 28, i * slotW + slotW / 2)} y={H - 4} textAnchor="middle" className="fill-muted-foreground text-[11px]">{slotLabel(s.day, step)}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// One small row of columns per name, all on the same scale, so places or sources can be compared over time.
function RowsOverTime({ slots, rows, step }: { slots: Slot[]; rows: { name: string; total: number; at: Map<string, number> }[]; step: "day" | "month" }) {
  const max = Math.max(...rows.flatMap((r) => [...r.at.values()]), 1);
  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <div key={r.name} className="grid grid-cols-[6.5rem_minmax(0,1fr)_2.5rem] items-end gap-3 sm:grid-cols-[10rem_minmax(0,1fr)_3rem]">
          <span className="break-words text-sm leading-tight text-foreground/90">{r.name}</span>
          <div className="flex h-9 items-end gap-px border-b border-border/40" role="img" aria-label={`${r.name}: ${slots.map((s) => `${slotLabel(s.day, step)} ${r.at.get(s.day) ?? 0}`).join(", ")}`}>
            {slots.map((s) => { const v = r.at.get(s.day) ?? 0; return <span key={s.day} title={`${slotLabel(s.day, step)}: ${v}`} className="flex h-full flex-1 items-end"><span className="w-full rounded-t-[2px] bg-primary" style={{ height: v ? `${Math.max(8, (v / max) * 100)}%` : 0 }} /></span>; })}
          </div>
          <span className="text-right text-sm tabular-nums text-foreground">{num(r.total)}</span>
        </div>
      ))}
      <div className="grid grid-cols-[6.5rem_minmax(0,1fr)_2.5rem] gap-3 text-[11px] text-muted-foreground sm:grid-cols-[10rem_minmax(0,1fr)_3rem]"><span /><span className="flex justify-between"><span>{slotLabel(slots[0].day, step)}</span><span>{step === "day" ? slotLabel(slots[slots.length - 1].day, step) : "This month"}</span></span><span className="text-right">People</span></div>
    </div>
  );
}

const MAP_W = 1440, MAP_H = 568; // admin-world.webp: longitude -180 to 180, latitude 84 to -58
const VIEWS = [{ value: "world", label: "World", box: [0, 0, 1440, 568] }, { value: "na", label: "North America", box: [180, 90, 380, 214] }, { value: "eu", label: "Europe", box: [640, 85, 260, 146] }, { value: "asia", label: "Asia and Pacific", box: [960, 130, 480, 400] }] as const;
function HeatMap({ places, words }: { places: Place[]; words: string }) {
  const [view, setView] = useState<(typeof VIEWS)[number]["value"]>("world");
  const [pick, setPick] = useState<number | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(700);
  useEffect(() => { const el = wrap.current; if (!el) return; const ro = new ResizeObserver(() => setW(el.clientWidth || 320)); ro.observe(el); return () => ro.disconnect(); }, []);
  const [bx, by, bw, bh] = VIEWS.find((v) => v.value === view)!.box;
  const px = bw / w; // map units per screen pixel, so spots keep their size at every zoom
  const max = Math.max(...places.map((p) => p.people), 1);
  const spots = places.flatMap((p, i) => (p.lat === null || p.lon === null || !Number.isFinite(p.lat) || !Number.isFinite(p.lon) ? [] : [{ p, i, x: ((p.lon + 180) / 360) * MAP_W, y: ((84 - p.lat) / 142) * MAP_H, r: (w < 500 ? 11 : 18) + (w < 500 ? 13 : 24) * Math.sqrt(p.people / max) }]));
  const unplaced = places.reduce((s, p) => s + p.people, 0) - spots.reduce((s, x) => s + x.p.people, 0);
  const nearest = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), mx = bx + (e.clientX - r.left) * px, my = by + (e.clientY - r.top) * px;
    let best: number | null = null, d = 26 * px;
    for (const s of spots) { const q = Math.hypot(s.x - mx, s.y - my); if (q < d) { d = q; best = s.i; } }
    setPick(best);
  };
  return (
    <div ref={wrap}>
      <Pills label="Part of the world" options={VIEWS.map(({ value, label }) => ({ value, label }))} value={view} onPick={(v) => { setView(v); setPick(null); }} />
      <p className="mt-3 min-h-10 text-sm sm:min-h-5 text-muted-foreground" aria-live="polite">{pick !== null && places[pick] ? <><span className="font-medium text-foreground">{placeName(places[pick])}</span> · {plural(places[pick].people, "person", "people")}</> : "Brighter spots had more people. Touch one to see the place."}</p>
      <svg viewBox={`${bx} ${by} ${bw} ${bh}`} data-map={spots.length} role="img" aria-label={`World map of real visitors ${words}: ${places.slice(0, 10).map((p) => `${placeName(p)} ${p.people}`).join(", ") || "none"}`}
        className="mt-2 block w-full touch-pan-y rounded-xl bg-black/25" onPointerMove={nearest} onPointerDown={nearest} onPointerLeave={(e) => { if (e.pointerType === "mouse") setPick(null); }}>
        <defs><radialGradient id="heat"><stop offset="0" stopColor="#ffd98a" stopOpacity="0.95" /><stop offset="0.3" stopColor="#f59e0b" stopOpacity="0.6" /><stop offset="0.65" stopColor="#dc5a1e" stopOpacity="0.25" /><stop offset="1" stopColor="#dc5a1e" stopOpacity="0" /></radialGradient></defs>
        <image href="/images/admin-world.webp" x="0" y="0" width={MAP_W} height={MAP_H} opacity="0.24" preserveAspectRatio="none" />
        <g style={{ mixBlendMode: "screen" }}>{spots.map((s) => <circle key={s.i} cx={s.x} cy={s.y} r={s.r * px} fill="url(#heat)" />)}</g>
        {spots.map((s) => <circle key={s.i} data-spot cx={s.x} cy={s.y} r={(pick === s.i ? 5 : 2.5) * px} fill="#fff4d6" />)}
      </svg>
      {unplaced > 0 && <p className="mt-2 text-xs text-muted-foreground">{plural(unplaced, "person", "people")} not on the map: their location was not recorded.</p>}
    </div>
  );
}

function group(items: { day: string; name: string; people: number }[], totals: { name: string; total: number }[], label: (n: string) => string) {
  return totals.slice(0, 6).map(({ name, total }) => ({ name: label(name), total, at: new Map(items.filter((i) => i.name === name).map((i) => [i.day, i.people])) }));
}

const torontoToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
const LOOK_EVERY = 15000, STALE = 5 * 60000, LONGEST_WAIT = 30 * 60000;

export function AudiencePanel({ children }: { children: React.ReactNode }) {
  const [days, setDays] = useState(7);
  const [data, setData] = useState<Audience | null>(null);
  const [week, setWeek] = useState<Audience | null>(null); // a single day has no trend, so "Today" keeps the week's
  const [failed, setFailed] = useState(false);
  const [kind, setKind] = useState("all");
  const [allPlaces, setAllPlaces] = useState(false);
  const [allVisits, setAllVisits] = useState(false);
  const request = useRef(0);
  const shown = useRef({ days: 7, today: "", at: 0, busy: false, wait: 60000 });
  // quiet: the numbers on screen stay until the new ones are here, and stay if the new ones fail
  const load = useCallback((d: number, quiet = false) => {
    const n = ++request.current; // only the newest choice may land
    const s = shown.current; s.days = d; s.busy = true; s.at = Date.now();
    const done = () => { if (n === request.current) s.busy = false; };
    const get = (x: number) => fetch(`/api/admin/audience?days=${x}`, { credentials: "include" }).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Audience>; });
    Promise.all([get(d), d === 1 ? get(7) : null]).then(([a, w]) => { if (n === request.current) { s.wait = a.today === torontoToday() ? 60000 : Math.min(LONGEST_WAIT, s.wait * 2); s.today = a.today; setFailed(false); setData(a); setWeek(w); } })
      .catch(() => { if (n === request.current) { if (quiet) s.wait = Math.min(LONGEST_WAIT, s.wait * 2); else { s.today = ""; setData(null); setFailed(true); } } }).finally(done);
  }, []);
  useEffect(() => { load(7); }, [load]);
  // A page left open moves on by itself at midnight in Toronto, and catches up when someone comes back to it.
  // A new day asks at once, then waits longer after each try that did not help (a wrong clock, no connection).
  useEffect(() => {
    let askedFor = "";
    const look = (back: boolean) => {
      const s = shown.current, age = Date.now() - s.at, day = torontoToday();
      if (document.hidden || s.busy || !s.today) return;
      if (day !== s.today ? askedFor !== day || age >= s.wait : back && age >= STALE) { askedFor = day; load(s.days, true); }
    };
    const timer = setInterval(() => look(false), LOOK_EVERY), onBack = () => look(true);
    document.addEventListener("visibilitychange", onBack); window.addEventListener("focus", onBack);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", onBack); window.removeEventListener("focus", onBack); };
  }, [load]);

  const period = PERIODS.find((p) => p.days === (data?.span ?? days)) ?? PERIODS[1];
  const picker = <Pills label="Period" options={PERIODS.map((p) => ({ value: p.days, label: p.label }))} value={days} onPick={(d) => { setDays(d); setKind("all"); setAllPlaces(false); setAllVisits(false); load(d); }} />;
  if (!data) return (
    <div className="space-y-6">
      {picker}
      {failed ? <p role="alert" className="text-sm text-muted-foreground">The visitor report did not load. <button type="button" onClick={() => { setFailed(false); load(days); }} className="min-h-9 text-primary underline">Try again</button></p> : <p className="text-sm text-muted-foreground">Loading visitors…</p>}
      {children}
    </div>
  );

  const { people, scan, bots } = data;
  const trend = week ?? data;
  const change = data.span > 1 && data.comparable && people.before > 0 ? Math.round(((people.now - people.before) / people.before) * 100) : null;
  const before = { 7: "the 7 days before", 30: "the 30 days before", 365: "the year before" }[data.span] ?? "the period before";
  const countryTotals = [...trend.places.reduce((m, p) => m.set(p.country ?? "?", (m.get(p.country ?? "?") ?? 0) + p.people), new Map<string, number>())].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total);
  const kinds = data.kinds.map((k) => k.name);
  const pages = data.pages.filter((p) => kind === "all" || p.kind === kind).slice(0, 10);
  const known = data.places.filter((p) => p.country);
  const places = allPlaces ? known : known.slice(0, 8);
  const visits = allVisits ? data.visits : data.visits.slice(0, 8);
  const more = "mt-4 min-h-9 text-sm text-primary underline underline-offset-4";

  return (
    <div className="space-y-6">
      <section aria-label="Real people" className="space-y-6">
        <div className="space-y-4">
          <div>
            <h2 className="text-2xl font-semibold leading-tight text-foreground" data-headline>{plural(people.now, "person", "people")} visited {period.words}</h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              {scan.people ? `${plural(scan.people, "person", "people")} scanned a mushroom: ${num(scan.anonymous)} not signed up, ${num(scan.signedIn)} signed up.` : "Nobody scanned a mushroom."}
              {change !== null && ` That is ${change === 0 ? "the same number of people as" : `${Math.abs(change)}% ${change > 0 ? "more" : "fewer"} people than`} ${before}.`} Bots and your own visits are left out.
            </p>
            <p className="mt-2 max-w-2xl text-xs leading-relaxed text-muted-foreground">Signed-in members are certain. Everyone else is a normal browser that did nothing automated, which cannot be proven to be a person. Someone who signs in during a visit can count twice.</p>
            {!data.complete && data.readFrom && <p role="status" className="mt-3 max-w-2xl rounded-lg border border-amber-400/40 bg-amber-400/10 p-3 text-sm text-foreground" data-incomplete>These numbers are not complete: there was too much to read, so everything before {slotLabel(data.readFrom, "day")} is missing and that day is only partly counted. Pick a shorter period.</p>}
          </div>
          {picker}
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="People" value={people.now} note={data.span === 1 ? "So far today" : `${num(people.today)} so far today`} />
          <Stat label="People who scanned" value={scan.people} note={plural(scan.scans, "scan in total", "scans in total")} />
          <Stat label="Pages opened" value={people.pageViews} note={people.now ? `About ${num(Math.round(people.pageViews / people.now))} each` : "None yet"} />
          <Stat label="Came back" value={people.returning} note="Visited on more than one day" />
        </div>

        <Panel id="trend" title={data.span === 365 ? "People by month" : "People by day"} note={trend.step === "day" ? `Full days only, midnight to midnight in Toronto, through ${slotLabel(trend.days[trend.days.length - 1].day, "day")}. Today is still counting: ${plural(trend.people.today, "person", "people")} so far.` : undefined}>
          <Columns slots={trend.days} field="people" step={trend.step} words={["person", "people"]} />
          {data.firstRecorded && data.firstRecorded > trend.days[0].day && <p className="mt-3 text-xs text-muted-foreground">Nothing was recorded before {slotLabel(data.firstRecorded, "day")}. Full tracking of every page started Dec 19, 2026.</p>}
        </Panel>

        <Panel id="map" title="Where they are" note="Placed by internet address, so a spot is the nearest city, not a home.">
          <HeatMap places={data.places} words={period.words} />
          {known.length > 0 && <div className="mt-6"><Bars items={places.map((p) => ({ name: placeName(p), value: p.people }))} unit={["person", "people"]} /></div>}
          {known.length > 8 && <button type="button" className={more} onClick={() => setAllPlaces(!allPlaces)}>{allPlaces ? "Show fewer places" : `Show all ${known.length} places`}</button>}
        </Panel>

        <Panel id="countries" title="Countries over time">
          {countryTotals.length ? <RowsOverTime slots={trend.days} step={trend.step} rows={group(trend.countryDays, countryTotals, countryName)} /> : <Empty>No visitors in this period.</Empty>}
        </Panel>

        <Panel id="sources" title="How they found you" note="The kind of site that sent them. Google does not tell websites what people searched for; those words are in your /d report.">
          {trend.sources.length ? <RowsOverTime slots={trend.days} step={trend.step} rows={group(trend.sourceDays, trend.sources.map((s) => ({ name: s.name, total: s.people })), (n) => n)} /> : <Empty>Nothing recorded yet. This starts filling in with new visits after this update goes live.</Empty>}
        </Panel>

        <Panel id="touched" title="What they looked at">
          {data.kinds.length ? (
            <div className="grid gap-8 lg:grid-cols-2">
              <Bars items={[...data.kinds, ...data.actions].sort((a, b) => b.people - a.people).map((k) => ({ name: k.name, value: k.people }))} unit={["person", "people"]} />
              <div className="min-w-0">
                <Pills label="Kind of page" options={[{ value: "all", label: "All pages" }, ...kinds.map((k) => ({ value: k, label: k }))]} value={kind} onPick={setKind} />
                <ol className="mt-4 divide-y divide-border/20" data-pages>
                  {pages.map((p) => <li key={p.kind + p.title} className="flex items-baseline justify-between gap-3 py-2.5 text-sm"><span className="min-w-0 break-words text-foreground/90">{p.title}{kind === "all" && p.title !== p.kind && <span className="block text-xs text-muted-foreground">{p.kind}</span>}</span><span className="shrink-0 tabular-nums">{plural(p.people, "person", "people")}</span></li>)}
                </ol>
              </div>
            </div>
          ) : <Empty>No pages opened in this period.</Empty>}
        </Panel>

        <Panel id="scans" title="What they scanned" note="Every photo is in the Scan Gallery at the top of this page.">
          {scan.list.length ? (
            <ul className="divide-y divide-border/20">
              {scan.list.slice(0, 10).map((s, i) => (
                <li key={s.at + i} className="flex items-center gap-3 py-3">
                  <span className="min-w-0 flex-1"><span className="block break-words text-sm text-foreground">{s.species ? <i>{s.species}</i> : "No match found"}{s.confidence !== null && <span className="text-muted-foreground"> · {s.confidence}%</span>}</span><span className="block break-words text-xs text-muted-foreground">{s.who ?? "Someone not signed up"} · {placeName(s)} · {when(s.at)}</span></span>
                </li>
              ))}
            </ul>
          ) : <Empty>No scans in this period.</Empty>}
        </Panel>

        <Panel id="visits" title="Latest visits" note="One line per visit, newest first, with what each person did in order.">
          {visits.length ? (
            <ul className="divide-y divide-border/20">
              {visits.map((v, i) => (
                <li key={v.at + i} className="py-4 first:pt-0" data-visit>
                  <p className="text-sm text-foreground"><span className="font-medium">{v.who ?? "Someone"}</span> in {placeName(v)}{v.scans > 0 && <span className="ml-2 rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">Scanned</span>}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{when(v.at)} · {v.device}{v.minutes > 0 && ` · ${plural(v.minutes, "minute", "minutes")}`}{v.source && ` · From: ${v.source}`}</p>
                  <p className="mt-2 break-words text-sm leading-relaxed text-foreground/80">{v.steps.map((s) => s.title).join(" → ")}{v.more > 0 && ` → ${num(v.more)} more`}</p>
                </li>
              ))}
            </ul>
          ) : <Empty>No visits in this period.</Empty>}
          {data.visits.length > 8 && <button type="button" className={more} onClick={() => setAllVisits(!allVisits)}>{allVisits ? "Show fewer visits" : `Show ${data.visits.length} visits`}</button>}
        </Panel>
      </section>

      {children}

      <section aria-label="Bots">
        <Panel id="bots" title={`Bots: ${plural(bots.events, "visit", "visits")} ${period.words}`} note={`From ${plural(bots.addresses, "address", "addresses")}. None of these are counted above. Most give their name. Possible bots look like normal browsers but arrived in a burst or opened pages too fast; only those visits are marked, and a few may be wrong.${data.unknown ? ` Another ${plural(data.unknown, "visit", "visits")} gave no browser name and ${data.unknown === 1 ? "is" : "are"} counted nowhere.` : ""}`}>
          {bots.events ? (
            <div className="space-y-8">
              <Columns slots={trend.days} field="bots" step={trend.step} words={["bot visit", "bot visits"]} bot />
              <div className="grid gap-8 lg:grid-cols-3">
                <div><h4 className="mb-3 text-sm font-medium text-foreground">Who they are</h4><Bars bot unit={["visit", "visits"]} items={bots.kinds.map((k) => ({ name: k.kind, value: k.events, note: k.top.map((t) => `${BOT_NAMES[t.name] ?? t.name} ${num(t.n)}`).join(" · ") }))} /></div>
                <div><h4 className="mb-3 text-sm font-medium text-foreground">Where they come from</h4><Bars bot unit={["visit", "visits"]} items={bots.places.slice(0, 10).map((p) => ({ name: placeName(p), value: p.events }))} /></div>
                <div><h4 className="mb-3 text-sm font-medium text-foreground">Pages they read most</h4><Bars bot unit={["visit", "visits"]} items={bots.pages.map((p) => ({ name: p.title === p.kind ? p.title : `${p.title} (${p.kind.toLowerCase()})`, value: p.events }))} /></div>
              </div>
            </div>
          ) : <Empty>No bots in this period.</Empty>}
        </Panel>
      </section>
    </div>
  );
}

const BOT_NAMES: Record<string, string> = {
  googlebot: "Google", "google-inspectiontool": "Google Search Console", "google-ads-check": "Google ads check", bingbot: "Bing", yandex: "Yandex", duckduck: "DuckDuckGo",
  baiduspider: "Baidu", applebot: "Apple", petalbot: "Huawei Petal", slurp: "Yahoo", gptbot: "OpenAI (training)", "oai-searchbot": "OpenAI search",
  "chatgpt-user": "ChatGPT user request", claudebot: "Anthropic Claude", "claude-web": "Anthropic Claude", "anthropic-ai": "Anthropic", perplexity: "Perplexity",
  ccbot: "Common Crawl", bytespider: "TikTok / ByteDance", amazonbot: "Amazon", "meta-externalagent": "Meta AI", "meta-webindexer": "Meta search index",
  ahrefsbot: "Ahrefs", semrushbot: "Semrush", dotbot: "Moz", mj12bot: "Majestic", facebookexternalhit: "Facebook / Instagram", twitterbot: "X (Twitter)",
  linkedinbot: "LinkedIn", whatsapp: "WhatsApp", slackbot: "Slack", discordbot: "Discord", telegrambot: "Telegram", headlesschrome: "Headless Chrome",
  "python-requests": "Python script", "go-http-client": "Go script", "curl/": "curl",
};
