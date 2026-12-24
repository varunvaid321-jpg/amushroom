// "Which photo should I add?" after a scan finds no likely match (Doof DOOF-GROWTH-NEXT-PHOTO, -VISION, -ONE-TAP, -HIDE;
// Varun, Dec 21 2026).
//
// The suggestion comes only from evidence about what each photo actually shows, never from which slots are empty:
// an underside photo placed in the "Top of cap" slot still counts as an underside view. When there is no evidence
// (no validated on-device model yet), when any photo is uncertain, or when no view is clearly missing, the answer is
// null and the result screen renders nothing at all: no button, placeholder, loading state or gap.

export type View = "cap" | "underside" | "stem" | "context";

/** What one photo shows, as probabilities 0..1 per view. `unknown` is the model's own "can't tell" score. */
export type PhotoViews = Record<View, number> & { unknown: number };

/** One entry per uploaded photo, in slot order; null where the slot is empty. */
export type PhotoEvidence = (PhotoViews | null)[];

export type NextPhoto = { view: View; slot: number; action: string; why: string };

// Thresholds a model must meet before anything is shown. A view is "present" in a photo at PRESENT or above;
// a photo is "certain" when its best view reaches CERTAIN and its unknown score stays below UNKNOWN_MAX.
export const PRESENT = 0.5;
export const CERTAIN = 0.8;
export const UNKNOWN_MAX = 0.2;

const ORDER: { view: View; role: number; action: string; why: string }[] = [
  { view: "underside", role: 1, action: "Add an underside photo", why: "the gills, pores or teeth under the cap" },
  { view: "stem", role: 2, action: "Add a whole-stem photo", why: "the full stem, including its base" },
  { view: "context", role: 3, action: "Add a photo of where it grows", why: "the wood, soil or plants around it" },
];

/**
 * The one photo worth adding next, or null. Null unless every uploaded photo is read with certainty and a
 * useful view is clearly absent from all of them. `filled[i]` says whether slot i already holds a photo.
 */
export function nextPhoto(evidence: PhotoEvidence | null | undefined, filled: boolean[]): NextPhoto | null {
  if (!evidence) return null;
  const photos = evidence.filter((e): e is PhotoViews => !!e);
  if (photos.length === 0) return null;
  if (filled.some((has, i) => has && !evidence[i])) return null; // a photo nobody has read yet: say nothing
  const certain = (p: PhotoViews) => {
    const best = Math.max(p.cap, p.underside, p.stem, p.context);
    return best >= CERTAIN && p.unknown < UNKNOWN_MAX;
  };
  if (!photos.every(certain)) return null; // any doubt about what a photo shows: say nothing
  const missing = ORDER.find((o) => photos.every((p) => p[o.view] < PRESENT));
  if (!missing) return null;
  // Put the new photo in the slot named for that view; if that slot is taken (e.g. by a mislabelled photo), use
  // the first empty slot. With no empty slot there is nowhere to add it, so say nothing.
  const slot = !filled[missing.role] ? missing.role : filled.findIndex((f) => !f);
  if (slot < 0) return null;
  return { view: missing.view, slot, action: missing.action, why: missing.why };
}

/**
 * Evidence for the current photos. No validated on-device model exists yet, so this returns null in production and
 * the prompt never appears. Preview builds made with NEXT_PUBLIC_PHOTO_EVIDENCE_FIXTURES=1 read synthetic evidence
 * from window.__photoEvidenceFixture so QA can exercise the screen; that flag is never set for production.
 */
export function photoEvidence(): PhotoEvidence | null {
  if (process.env.NEXT_PUBLIC_PHOTO_EVIDENCE_FIXTURES !== "1" || typeof window === "undefined") return null;
  const f = (window as unknown as { __photoEvidenceFixture?: PhotoEvidence }).__photoEvidenceFixture;
  return Array.isArray(f) ? f : null;
}
