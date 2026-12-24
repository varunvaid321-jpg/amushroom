import type { UploadSummary } from "@/lib/api";

const text = (v: unknown) => (typeof v === "string" ? v : "");
const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/**
 * Reads the scan history answer. An answer that is not a history throws, so the page can say
 * "couldn't load" instead of "no history" or falling over. One damaged row is left out; the rest stay.
 */
export function readHistory(data: unknown): UploadSummary[] {
  const rows = (data as { uploads?: unknown } | null)?.uploads;
  if (!Array.isArray(rows)) throw new Error("Unexpected history answer");
  const good = rows.flatMap((row: Partial<UploadSummary> | null) => {
    if (!row || typeof row !== "object" || !row.id || Number.isNaN(Date.parse(text(row.createdAt)))) return [];
    return [{
      ...row,
      imageCount: count(row.imageCount),
      primaryMatch: text(row.primaryMatch),
      primaryConfidence: typeof row.primaryConfidence === "number" ? row.primaryConfidence : null,
      topMatches: Array.isArray(row.topMatches) ? row.topMatches.filter((m) => m && typeof m === "object") : [],
    } as UploadSummary];
  });
  if (rows.length > 0 && good.length === 0) throw new Error("No readable rows in the history answer");
  return good;
}
