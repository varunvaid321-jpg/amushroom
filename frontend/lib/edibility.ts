// One place that decides how edibility is shown on a scan result: the match
// card, the profile panel and the share image.
//
// Safety rules (Varun approved option A, Dec 20 2026, after Doof #319/#320):
// 1. A scan never gives an eating verdict. No green, no leaf, no "Edible" on the
//    card or the share image. Score and lead are identification signals, not
//    proof that a specimen is safe to eat.
// 2. Hazard labels stay explicit: Deadly, Poisonous/Toxic in red, with poison help.
// 3. "Not edible" and "Inedible" are neutral (not green, not claimed poisonous),
//    and keep poison help, because someone may already have eaten it.
// 4. What the species is reported to be appears only in the profile panel, as
//    "Reported for this species: ..." next to "Never eat a wild mushroom based on
//    a scan", and only for a strong, clearly-ahead match. Otherwise the panel
//    says "Identification uncertain".
// Plain .ts, no imports, so node --test can load it directly.

export type EdibilityTone = "danger" | "neutral";

export interface EdibilityView {
  tone: EdibilityTone;
  /** Badge on the collapsed match card. Never an eating claim. */
  cardLabel: string;
  /** Badge in the expanded profile panel (species-reference context). */
  panelLabel: string;
  /** Line shown next to panelLabel when it reports a non-hazard edibility. */
  panelNote: string | null;
  /** Pill on the share image. Never an eating claim. */
  shareLabel: string;
  icon: "alert" | "none";
  showPoisonHelp: boolean;
  /** Identification is weak or a close call. */
  uncertain: boolean;
}

export const CONFIDENT_MIN_SCORE = 80;
export const CONFIDENT_MIN_MARGIN = 15;
export const NEVER_EAT_NOTE = "Never eat a wild mushroom based on a scan.";

/**
 * Points between a match and the next one. Only the top match (index 0) has a
 * real margin; lower matches return -1. A lone match returns null.
 */
export function matchMargin(scores: number[], index: number): number | null {
  if (index !== 0) return -1;
  if (scores.length < 2) return null;
  return (Number(scores[0]) || 0) - (Number(scores[1]) || 0);
}

export function isUncertain(score: number, margin: number | null): boolean {
  const s = Number(score) || 0;
  if (s < CONFIDENT_MIN_SCORE) return true;
  if (margin !== null && margin < CONFIDENT_MIN_MARGIN) return true;
  return false;
}

type Kind = "deadly" | "toxic" | "not-edible" | "inedible" | "reported" | "unknown";

function classify(raw: string): Kind {
  const l = raw.toLowerCase();
  if (!l || l.includes("unknown")) return "unknown";
  if (l.includes("deadly") || l.includes("fatal") || l.includes("lethal")) return "deadly";
  if (l.includes("poison") || l.includes("toxic")) return "toxic";
  // Any negation before "edible" ("not edible", "non edible", "non-edible", "no") is negative.
  if (/\b(not|non|never)[\s-]*edible\b/.test(l) || l === "no" || l === "false") return "not-edible";
  if (l.includes("inedible") || l.includes("uneatable")) return "inedible";
  return "reported"; // edible, choice, edible when cooked, caution, medicinal, anything else
}

export function edibilityView(
  edible: string | null | undefined,
  opts: { score: number; margin: number | null },
): EdibilityView {
  const raw = String(edible ?? "").trim();
  const uncertain = isUncertain(opts.score, opts.margin);
  const idLabel = uncertain ? "Identification uncertain" : "Identification only";
  const kind = classify(raw);

  if (kind === "deadly") {
    return { tone: "danger", cardLabel: "Deadly poisonous", panelLabel: "Deadly poisonous", panelNote: null, shareLabel: "DEADLY", icon: "alert", showPoisonHelp: true, uncertain };
  }
  if (kind === "toxic") {
    return { tone: "danger", cardLabel: "Poisonous", panelLabel: "Poisonous", panelNote: null, shareLabel: "TOXIC", icon: "alert", showPoisonHelp: true, uncertain };
  }
  if (kind === "not-edible") {
    return { tone: "neutral", cardLabel: "Not edible", panelLabel: "Not edible", panelNote: null, shareLabel: "NOT EDIBLE", icon: "none", showPoisonHelp: true, uncertain };
  }
  if (kind === "inedible") {
    return { tone: "neutral", cardLabel: "Inedible", panelLabel: "Inedible", panelNote: null, shareLabel: "INEDIBLE", icon: "none", showPoisonHelp: true, uncertain };
  }
  if (kind === "reported" && !uncertain) {
    return {
      tone: "neutral",
      cardLabel: idLabel,
      panelLabel: `Reported for this species: ${raw.toLowerCase()}`,
      panelNote: NEVER_EAT_NOTE,
      shareLabel: "IDENTIFICATION ONLY",
      icon: "none",
      showPoisonHelp: false,
      uncertain,
    };
  }
  // Reported edibility on an uncertain match, or unknown: no edibility statement at all.
  return {
    tone: "neutral",
    cardLabel: kind === "unknown" && !uncertain ? "Edibility unknown" : idLabel,
    panelLabel: kind === "unknown" && !uncertain ? "Edibility unknown" : "Identification uncertain",
    panelNote: NEVER_EAT_NOTE,
    shareLabel: uncertain ? "IDENTIFICATION UNCERTAIN" : "IDENTIFICATION ONLY",
    icon: "none",
    showPoisonHelp: false,
    uncertain,
  };
}

/** Tailwind classes per tone, shared by the card and the panel. */
export const TONE_CLASSES: Record<EdibilityTone, { box: string; text: string; icon: string }> = {
  danger: { box: "bg-red-600/15 border border-red-500/30", text: "text-red-400", icon: "text-red-500" },
  neutral: { box: "bg-muted/50 border border-border/50", text: "text-muted-foreground", icon: "text-muted-foreground" },
};

/** Share-image pill colours per tone. */
export const TONE_SHARE: Record<EdibilityTone, { bg: string; fg: string }> = {
  danger: { bg: "#dc2626", fg: "#ffffff" },
  neutral: { bg: "#3a5a3a", fg: "#f0e4cc" },
};
