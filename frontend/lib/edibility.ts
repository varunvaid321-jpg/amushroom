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

/** True when any displayed match other than `index` is rated deadly. */
export function hasDeadlyAlternate(labels: (string | null | undefined)[], index: number): boolean {
  return labels.some((l, i) => i !== index && classify(String(l ?? "")) === "deadly");
}

export function isUncertain(score: number, margin: number | null): boolean {
  const s = Number(score) || 0;
  if (s < CONFIDENT_MIN_SCORE) return true;
  if (margin !== null && margin < CONFIDENT_MIN_MARGIN) return true;
  return false;
}

/** Matches below this score are not shown as cards. A dangerous one is still named in the notice. */
export const MIN_SHOWN_SCORE = 30;

type Named = { commonName: string; score: number; edible: string };

export interface ResultNotice {
  text: string;
  /** The sentence naming dangerous matches, or "". */
  danger: string;
  /** Something about this result does not add up: show no confident wording and offer no share image. */
  doubtful: boolean;
  strong: boolean;
}

/**
 * The one notice above a result. `named` = how many of the top matches are shown in full below it.
 * Every dangerous match that is not shown in full is named here, however low its score.
 */
export function resultNotice(
  scan: { matches: Named[]; moreDangers: Named[]; notMushroom: boolean; mixed: boolean; unreadable: number; conflicting: boolean },
  named: number,
): ResultNotice {
  const list = [...scan.matches.slice(named), ...scan.moreDangers].filter((m) => m.score >= 1 && ["deadly", "toxic"].includes(classify(m.edible)))
    .map((m) => `${m.commonName} (${m.score}%, ${classify(m.edible) === "deadly" ? "deadly" : "poisonous"})`);
  const danger = list.length ? `Dangerous possible match${list.length > 1 ? "es" : ""}: ${list.slice(0, 3).join(", ")}${list.length > 3 ? ` and ${list.length - 3} more` : ""}.` : "";
  const unsure = (scan.matches[0]?.score ?? 0) < 70;
  const doubtful = scan.notMushroom || scan.mixed || scan.unreadable > 0 || scan.conflicting || !!danger;
  const reason = scan.notMushroom
    ? "These photos may not show a mushroom. Try one clear photo with the whole mushroom in view."
    : scan.mixed
      ? "These photos may show more than one kind of mushroom. Scan each one on its own."
      : scan.unreadable > 0
        ? "Part of the answer could not be read, so a match may be missing. Try the scan again."
        : scan.conflicting
          ? "The answer disagrees with itself about whether a match is dangerous. Treat it as dangerous."
        : unsure
          ? "The match is unsure. Compare it with the look-alikes."
          : danger ? "" : "A match is an estimate, not proof.";
  return {
    text: [reason, danger, "Never eat a wild mushroom based on a photo or an app."].filter(Boolean).join(" "),
    danger,
    doubtful,
    strong: doubtful || unsure,
  };
}

type Kind = "deadly" | "toxic" | "not-edible" | "inedible" | "reported" | "unknown";

// Labels we will repeat as "Reported for this species: ...". Anything else from upstream is
// never echoed (Doof DOOF-AM249-A2-REVIEW): it is treated as unknown.
const REPORTED_LABELS: Record<string, string> = {
  "edible (choice)": "edible (choice)",
  choice: "edible (choice)",
  edible: "edible",
  yes: "edible",
  "edible when cooked": "edible when cooked",
  "edible with caution": "edible with caution",
  caution: "edible with caution",
  medicinal: "medicinal",
};

function classify(raw: string): Kind {
  const l = raw.toLowerCase();
  // Hazards are checked first, so "unknown, possibly deadly" can never be suppressed as unknown.
  if (l.includes("deadly") || l.includes("fatal") || l.includes("lethal")) return "deadly";
  if (l.includes("poison") || l.includes("toxic")) return "toxic";
  // Any negation before "edible" ("not edible", "non edible", "non-edible", "no") is negative.
  if (/\b(not|non|never)[\s-]*edible\b/.test(l) || l === "no" || l === "false") return "not-edible";
  if (l.includes("inedible") || l.includes("uneatable")) return "inedible";
  if (REPORTED_LABELS[l.trim()]) return "reported";
  return "unknown"; // empty, "unknown", or anything unexpected
}

export function edibilityView(
  edible: string | null | undefined,
  opts: { score: number; margin: number | null; alternateDeadly?: boolean },
): EdibilityView {
  const raw = String(edible ?? "").trim();
  const uncertain = isUncertain(opts.score, opts.margin);
  // The optional "Reported for this species" line is only shown when there is a real runner-up to
  // be ahead of (not a lone candidate) and no other displayed candidate is rated deadly.
  const mayReport = !uncertain && opts.margin !== null && !opts.alternateDeadly;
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
  if (kind === "reported" && mayReport) {
    return {
      tone: "neutral",
      cardLabel: idLabel,
      panelLabel: `Reported for this species: ${REPORTED_LABELS[raw.toLowerCase()]}`,
      panelNote: NEVER_EAT_NOTE,
      shareLabel: "IDENTIFICATION ONLY",
      icon: "none",
      showPoisonHelp: false,
      uncertain,
    };
  }
  // Reported edibility we will not repeat (uncertain, lone, deadly alternate), or unknown:
  // no edibility statement at all.
  return {
    tone: "neutral",
    cardLabel: kind === "unknown" && !uncertain ? "Edibility unknown" : idLabel,
    panelLabel: kind === "unknown" && !uncertain ? "Edibility unknown" : uncertain ? "Identification uncertain" : "Identification only",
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
  neutral: { bg: "#3f3f46", fg: "#f4f4f5" },
};
