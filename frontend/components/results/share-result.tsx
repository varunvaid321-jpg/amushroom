"use client";

import { useState } from "react";
import { Share2, Check } from "lucide-react";
import { track } from "@/lib/track";

/** Share a match without the user's photo: species name, a "possible match" note and a link. */
export function ShareResult({ name, sci, guideUrl }: { name: string; sci: string; guideUrl?: string | null }) {
  const [copied, setCopied] = useState(false);
  const url = `${guideUrl || "https://orangutany.com"}${(guideUrl || "").includes("?") ? "&" : "?"}utm_source=share&utm_medium=result`;
  const text = `Orangutany Mushroom ID says this could be ${name} (${sci}). A possible match, not a safety decision. Identify yours free:`;
  async function onShare() {
    track("button_click", { button: "share_result", species: sci });
    try {
      if (navigator.share) { await navigator.share({ title: `${name} — Orangutany Mushroom ID`, text, url }); return; }
      await navigator.clipboard.writeText(`${text} ${url}`);
      setCopied(true); setTimeout(() => setCopied(false), 2000);
    } catch { /* user cancelled */ }
  }
  return (
    <button type="button" onClick={onShare} className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold text-foreground hover:bg-muted/50">
      {copied ? <Check className="h-4 w-4 text-green-400" /> : <Share2 className="h-4 w-4" />}
      {copied ? "Link copied" : "Share"}
    </button>
  );
}
