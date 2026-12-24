import type { UploadSummary } from "@/lib/api";

export interface HistoryList {
  uploads: UploadSummary[];
  /** Rows that could not be read. The page says so instead of showing a short list as the whole history. */
  missing: number;
}

class Damaged extends Error {}
type Row = Record<string, unknown>;

// Empty is fine (the server stores empty names); the wrong kind of value means the row is damaged
const object = (v: unknown): Row => { if (!v || typeof v !== "object" || Array.isArray(v)) throw new Damaged(); return v as Row; };
const text = (v: unknown): string => { if (v == null) return ""; if (typeof v !== "string") throw new Damaged(); return v; };
const percent = (v: unknown): number | null => { if (v == null) return null; if (typeof v !== "number" || !(v >= 0 && v <= 100)) throw new Damaged(); return v; };
const whole = (v: unknown): number => { if (v == null) return 0; if (!Number.isInteger(v) || (v as number) < 0) throw new Damaged(); return v as number; };
const list = (v: unknown): Row[] => { if (v == null) return []; if (!Array.isArray(v)) throw new Damaged(); return v.map(object); };

/** Builds a clean row from known fields only, so nothing unexpected can reach the page. */
function readRow(value: unknown): UploadSummary {
  const row = object(value), id = text(row.id), createdAt = text(row.createdAt);
  if (!id || Number.isNaN(Date.parse(createdAt))) throw new Damaged();
  return {
    id,
    createdAt,
    imageCount: whole(row.imageCount),
    primaryMatch: text(row.primaryMatch),
    primaryConfidence: percent(row.primaryConfidence),
    mixedSpecies: row.mixedSpecies === true,
    consistencyMessage: text(row.consistencyMessage) || null,
    userStory: text(row.userStory) || null,
    coverImageUrl: text(row.coverImageUrl),
    coverFileName: text(row.coverFileName),
    previewImages: list(row.previewImages).map((p) => ({ id: whole(p.id), role: text(p.role), filename: text(p.filename), mimeType: text(p.mimeType), previewUrl: text(p.previewUrl) })),
    topMatches: list(row.topMatches).map((m) => ({ rank: whole(m.rank), scientificName: text(m.scientificName), commonName: text(m.commonName), confidence: percent(m.confidence) ?? 0 })),
  };
}

/**
 * Reads the scan history answer. An answer that is not a history throws, so the page can say
 * "couldn't load" instead of "no history" or falling over.
 */
export function readHistory(data: unknown): HistoryList {
  const rows = (data as { uploads?: unknown } | null)?.uploads;
  if (!Array.isArray(rows)) throw new Error("Unexpected history answer");
  const uploads: UploadSummary[] = [], ids = new Set<string>();
  for (const value of rows) {
    try {
      const row = readRow(value);
      if (ids.has(row.id)) throw new Damaged();
      ids.add(row.id);
      uploads.push(row);
    } catch (e) {
      if (!(e instanceof Damaged)) throw e;
    }
  }
  if (rows.length > 0 && uploads.length === 0) throw new Error("No readable rows in the history answer");
  return { uploads, missing: rows.length - uploads.length };
}
