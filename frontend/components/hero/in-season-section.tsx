"use client";

import { useEffect, useMemo, useState } from "react";
import data from "@/lib/in-season.json";
import { track } from "@/lib/track";
import { Container } from "@/components/layout/container";

const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const LABEL: Record<string, string> = { edible: "Edible species", "edible-with-caution": "Edible with caution", inedible: "Not edible", toxic: "Toxic", deadly: "Deadly" };
const TONE: Record<string, string> = { edible: "bg-zinc-800 text-foreground/85", "edible-with-caution": "bg-amber-500 text-black", inedible: "bg-zinc-600 text-white", toxic: "bg-red-600 text-white", deadly: "bg-red-800 text-white" };
const KEY = "orangutany_region";

/** "In season near you": species with the most records in a chosen region, peaking this month. Region only, never location. */
export function InSeasonSection() {
  const [region, setRegion] = useState(data.regions[0].slug);
  const month = MON[new Date().getMonth()];
  useEffect(() => { const r = localStorage.getItem(KEY); if (r && data.regions.some((x) => x.slug === r)) setRegion(r); }, []);
  const r = data.regions.find((x) => x.slug === region)!;
  const list = useMemo(() => {
    const now = r.species.filter((s) => s.peak.split(/\s+/).includes(month));
    return { now: now.length > 0, items: (now.length ? now : r.species).slice(0, 8) };
  }, [r, month]);

  return (
    <section id="in-season" data-track-section="home_in_season" className="@container border-t border-border/30 py-12">
      <Container>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-foreground">In season near you</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {list.now ? `Peaking in ${r.region} in ${month}, by public sighting records.` : `Most-recorded in ${r.region}. Few species peak in ${month}.`}
          </p>
        </div>
        <label className="min-w-0 max-w-full text-sm text-muted-foreground">
          Region{" "}
          <select
            value={region}
            onChange={(e) => { setRegion(e.target.value); localStorage.setItem(KEY, e.target.value); track("button_click", { button: "in_season_region", region: e.target.value }); }}
            className="ml-1 min-h-[44px] max-w-[calc(100%-0.25rem)] rounded-lg border border-border bg-card px-3 text-foreground"
          >
            {data.regions.map((x) => <option key={x.slug} value={x.slug}>{x.region}, {x.country}</option>)}
          </select>
          {/* The closed list cuts long names at large text, so the whole name also stands below it. */}
          <span aria-hidden="true" data-region-name className="mt-1 hidden text-foreground tight:block">{r.region}, {r.country}</span>
        </label>
      </div>
      <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 tight:grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))]">
        {list.items.map((s) => (
          <li key={s.slug} className="overflow-hidden rounded-xl border border-border bg-card">
            <a href={`https://guide.orangutany.com/mushrooms/${s.slug}?utm_source=app&utm_medium=in_season`} target="_blank" rel="noopener noreferrer" className="block">
              <div className="relative aspect-[3/2] bg-muted">
                {s.img && <img src={s.img} alt={`${s.name} (${s.sci})`} loading="lazy" className="h-full w-full object-contain bg-black/40" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />}
              </div>
              <div className="p-3">
                {LABEL[s.edibility] && (
                  <p className={`m-0 mb-1.5 inline-block rounded px-1.5 py-0.5 text-[0.6875rem] font-bold ${TONE[s.edibility]}`}>{LABEL[s.edibility]}</p>
                )}
                <p className="text-sm font-semibold text-foreground">{s.name}</p>
                <p className="text-xs italic text-muted-foreground">{s.sci}</p>
              </div>
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">Source: {data.source}, retrieved {data.retrieved}. Records show where people look as much as what grows. Never eat a wild mushroom based on a list or a scan.</p>
      </Container>
    </section>
  );
}
