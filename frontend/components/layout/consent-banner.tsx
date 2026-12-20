"use client";

import { GA_ID } from "@/lib/analytics-config";
import { useEffect, useState } from "react";

const KEY = "orangutany_consent";
type Gtag = (...args: unknown[]) => void;

/** Shown only when GA4 is configured and the visitor looks to be in Europe/UK; stores the choice. */
export function ConsentBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!GA_ID) return;
    const saved = localStorage.getItem(KEY);
    if (saved) return;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    // Every zone covering a country in the consent-denied list (EEA, UK, CH), incl. Cyprus
    // (Asia/Nicosia, Asia/Famagusta), the Azores, Canaries, Madeira and Iceland.
    const EXTRA = ["Atlantic/Reykjavik", "Atlantic/Canary", "Atlantic/Madeira", "Atlantic/Azores", "Atlantic/Faroe", "Asia/Nicosia", "Asia/Famagusta", "Arctic/Longyearbyen"];
    if (tz.startsWith("Europe/") || EXTRA.includes(tz)) setShow(true);
  }, []);
  if (!show) return null;
  const choose = (granted: boolean) => {
    localStorage.setItem(KEY, granted ? "granted" : "denied");
    const g = (globalThis as { gtag?: Gtag }).gtag;
    g?.("consent", "update", { analytics_storage: granted ? "granted" : "denied" });
    setShow(false);
  };
  return (
    <div role="dialog" aria-label="Cookie choice" className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-[60] mx-auto max-w-lg rounded-xl border border-border bg-background/95 p-4 text-sm shadow-xl backdrop-blur sm:inset-x-auto sm:right-4">
      <p className="text-foreground/90">
        Mind if we use a few analytics cookies to see how Orangutany Mushroom ID gets used?
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <button onClick={() => choose(false)} className="min-h-[40px] rounded-full border border-border px-4 font-semibold text-foreground hover:bg-muted/50">No thanks</button>
        <button onClick={() => choose(true)} className="min-h-[40px] rounded-full bg-primary px-4 font-semibold text-primary-foreground hover:bg-primary/90">Sure</button>
      </div>
    </div>
  );
}
