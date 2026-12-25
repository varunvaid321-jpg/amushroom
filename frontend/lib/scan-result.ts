import type { ConsistencyCheck, Match, QuotaInfo, UploadGuidance } from "@/lib/api";

// Everything the results area shows passes through here first, for new and saved scans.
// A damaged answer throws (the page says "couldn't read"); an empty list is an honest "no match".

export interface ScanResult {
  matches: Match[];
  /** Matches that could not be read. The page says so: one of them could be a dangerous one. */
  unreadable: number;
  /** The identification service itself says these photos probably show no mushroom. */
  notMushroom: boolean;
  /** The answer says both "edible" and "dangerous" about one species. */
  conflicting: boolean;
  /** Dangerous species further down the answer. They get no card, only a place in the notice. */
  moreDangers: { commonName: string; score: number; edible: string }[];
  uploadGuidance: UploadGuidance | null;
  consistencyCheck: ConsistencyCheck | null;
  uploadId: string | null;
  quotaExceeded: boolean;
  quota: QuotaInfo | null;
}

export class UnreadableScan extends Error {
  constructor() {
    super("We couldn't read the result. Please try again.");
    this.name = "UnreadableScan";
  }
}

type Row = Record<string, unknown>;
const object = (v: unknown): Row | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : null);
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const texts = (v: unknown): string[] => (Array.isArray(v) ? v.map(text).filter(Boolean) : []);
/** Only ordinary web addresses: never javascript:, data: or a half address. */
const link = (v: unknown): string => {
  try {
    const u = new URL(text(v));
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : "";
  } catch {
    return "";
  }
};

// Older saved scans carry these lines. Nothing was compared with the photo, so they are not repeated.
const UNPROVEN = /^(key visual traits align|the species profile details align)/i;

function readLookAlike(v: unknown): Match["lookAlikes"][number] | null {
  if (typeof v === "string") return v.trim() || null;
  const row = object(v), name = text(row?.name), slug = text(row?.slug);
  if (!row || !name) return null;
  return { name, slug: /^[a-z0-9-]+$/.test(slug) ? slug : "", imageUrl: link(row.imageUrl), distinction: text(row.distinction) };
}

function readMatch(v: unknown): Match | null {
  const row = object(v), score = row?.score;
  if (!row || typeof score !== "number" || !(score >= 0 && score <= 100)) return null;
  const scientificName = text(row.scientificName), commonName = text(row.commonName) || scientificName;
  if (!commonName) return null;
  const tax = object(row.taxonomy);
  return {
    commonName,
    scientificName: scientificName || commonName,
    score: Math.round(score),
    edible: text(row.edible) || "Unknown",
    psychedelic: text(row.psychedelic) || "Unknown",
    traits: texts(row.traits),
    taxonomy: { genus: text(tax?.genus), family: text(tax?.family), order: text(tax?.order) },
    lookAlikes: Array.isArray(row.lookAlikes) ? row.lookAlikes.map(readLookAlike).filter((l) => l !== null) : [],
    guideUrl: link(row.guideUrl) || null,
    guideHeroImage: link(row.guideHeroImage) || null,
    story: text(row.story) || null,
    regional: Array.isArray(row.regional)
      ? row.regional.map(object).filter((r): r is Row => !!r && !!text(r.region) && typeof r.rank === "number")
          .map((r) => ({ region: text(r.region), country: text(r.country), rank: r.rank as number, peak: text(r.peak) }))
      : null,
    description: text(row.description),
    wikiUrl: link(row.wikiUrl),
    representativeImage: link(row.representativeImage),
    whyMatch: texts(row.whyMatch).filter((w) => !UNPROVEN.test(w)),
    caution: text(row.caution) || "Do not consume without local expert verification.",
    // A number that belongs to another species than the name would draw that species' map
    gbifId: row.numberConflict !== true && Number.isInteger(row.gbifId) && (row.gbifId as number) > 0 ? (row.gbifId as number) : null,
  };
}

export function readScan(data: unknown): ScanResult {
  const row = object(data);
  if (!row || !Array.isArray(row.matches)) throw new UnreadableScan();
  const matches = row.matches.map(readMatch).filter((m) => m !== null).sort((a, b) => b.score - a.score);
  if (row.matches.length > 0 && matches.length === 0) throw new UnreadableScan();
  const guidance = object(row.uploadGuidance), check = object(row.consistencyCheck), quota = object(row.quota);
  return {
    matches,
    // The server may have left some out already
    unreadable: row.matches.length - matches.length + (Number.isInteger(row.unreadable) && (row.unreadable as number) > 0 ? (row.unreadable as number) : 0),
    notMushroom: row.notMushroom === true,
    conflicting: row.conflicting === true,
    moreDangers: (Array.isArray(row.moreDangers) ? row.moreDangers : []).map(readMatch).filter((m) => m !== null),
    uploadGuidance: guidance && { uploadedRoles: texts(guidance.uploadedRoles), missingRecommendedRoles: texts(guidance.missingRecommendedRoles) },
    consistencyCheck: check && { likelyMixed: check.likelyMixed === true, message: text(check.message), perPhoto: [] },
    uploadId: text(row.uploadId) || null,
    quotaExceeded: row.quota_exceeded === true,
    quota: quota as QuotaInfo | null,
  };
}
