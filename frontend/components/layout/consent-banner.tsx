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
    if (tz.startsWith("Europe/") || tz === "Atlantic/Reykjavik" || tz === "Atlantic/Canary" || tz === "Atlantic/Madeira") setShow(true);
  }, []);
  if (!show) return null;
  const choose = (granted: boolean) => {
    localStorage.setItem(KEY, granted ? "granted" : "denied");
    const g = (globalThis as { gtag?: Gtag }).gtag;
    g?.("consent", "update", { analytics_storage: granted ? "granted" : "denied" });
    setShow(false);
  };
  return (
    <div role="dialog" aria-label="Cookie choice" className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-lg rounded-xl border border-border bg-background/95 p-4 text-sm shadow-xl backdrop-blur sm:inset-x-auto sm:right-4">
      <p className="text-foreground/90">
        We&apos;d like to use Google Analytics cookies to understand how people use Orangutany Mushroom ID. We never sell your data.
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <button onClick={() => choose(false)} className="min-h-[40px] rounded-full border border-border px-4 font-semibold text-foreground hover:bg-muted/50">Decline</button>
        <button onClick={() => choose(true)} className="min-h-[40px] rounded-full bg-primary px-4 font-semibold text-primary-foreground hover:bg-primary/90">Accept</button>
      </div>
    </div>
  );
}
