import { AlertTriangle } from "lucide-react";

/** Standing warning: an app result is never a reason to eat a wild mushroom. */
export function NeverEatNote({ tone = "quiet", children }: { tone?: "quiet" | "strong"; children?: React.ReactNode }) {
  const cls = tone === "strong" ? "border-red-500/40 bg-red-500/10 text-red-100" : "border-border bg-muted/30 text-muted-foreground";
  return (
    <p role="note" className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-left text-xs leading-snug sm:text-sm ${cls}`}>
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{children ?? "Never eat a wild mushroom based on a photo or an app result."}</span>
    </p>
  );
}
