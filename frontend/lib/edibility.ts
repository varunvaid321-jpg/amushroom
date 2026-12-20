// One place that decides how an edibility label is shown (colour, icon, wording,
// poison help) for the result card, the profile panel and the share image.
//
// Safety rules (Varun, Dec 20 2026):
// 1. Never show a dangerous or non-edible label in green. The old checks used
//    label.includes("edible"), which matched "Not edible" and "Inedible".
// 2. Only show a green "Edible" when the match is strong: score >= 80 and, for
//    the top match, at least 15 points ahead of the next one. Anything weaker
//    is shown grey as "Edible species, not confirmed". Non-top matches are never
//    green, because a stronger match sits above them.
// No plain .ts imports here, so node --test can load it directly.

export type EdibilityTone = "danger" | "caution" | "safe" | "neutral";

export interface EdibilityView {
  tone: EdibilityTone;
  /** Text for the badge or pill. */
  label: string;
  /** Short uppercase text for the share image. */
  shareLabel: string;
  icon: "leaf" | "alert" | "none";
  /** Show the poison-centre help box. */
  showPoisonHelp: boolean;
  /** An edible label held back because the match is not strong enough. */
  unconfirmed: boolean;
}

export const EDIBLE_CONFIRM_MIN_SCORE = 80;
export const EDIBLE_CONFIRM_MIN_MARGIN = 15;

/**
 * Margin between a match and the next strongest one. Only the top match
 * (index 0) can be confirmed: other matches return -1.
 * A lone match returns null (no competitor).
 */
export function matchMargin(scores: number[], index: number): number | null {
  if (index !== 0) return -1;
  if (scores.length < 2) return null;
  return (Number(scores[0]) || 0) - (Number(scores[1]) || 0);
}

export function edibilityView(
  edible: string | null | undefined,
  opts: { score: number; margin: number | null },
): EdibilityView {
  const raw = String(edible ?? "").trim();
  const l = raw.toLowerCase();

  if (l.includes("deadly")) {
    return { tone: "danger", label: "Deadly poisonous", shareLabel: "DEADLY", icon: "alert", showPoisonHelp: true, unconfirmed: false };
  }
  if (l.includes("poison") || l.includes("toxic")) {
    return { tone: "danger", label: raw || "Poisonous", shareLabel: "TOXIC", icon: "alert", showPoisonHelp: true, unconfirmed: false };
  }
  // The server maps poison/toxicity text and edible:false to "Not edible".
  if (l.startsWith("not ") || l === "no" || l.includes("non-edible") || l.includes("not edible")) {
    return { tone: "danger", label: "Not edible", shareLabel: "NOT EDIBLE", icon: "alert", showPoisonHelp: true, unconfirmed: false };
  }
  if (l.includes("inedible")) {
    return { tone: "neutral", label: "Inedible", shareLabel: "INEDIBLE", icon: "none", showPoisonHelp: true, unconfirmed: false };
  }
  if (l.includes("caution")) {
    return { tone: "caution", label: raw, shareLabel: "CAUTION", icon: "alert", showPoisonHelp: false, unconfirmed: false };
  }
  if (l.includes("edible") || l === "choice" || l === "yes") {
    const score = Number(opts.score) || 0;
    const margin = opts.margin;
    const strong = score >= EDIBLE_CONFIRM_MIN_SCORE && (margin === null || margin >= EDIBLE_CONFIRM_MIN_MARGIN);
    if (strong) {
      return { tone: "safe", label: raw === "yes" ? "Edible" : raw, shareLabel: "EDIBLE", icon: "leaf", showPoisonHelp: false, unconfirmed: false };
    }
    return {
      tone: "neutral",
      label: "Edible species, not confirmed",
      shareLabel: "NOT CONFIRMED",
      icon: "none",
      showPoisonHelp: false,
      unconfirmed: true,
    };
  }
  if (!l || l.includes("unknown")) {
    return { tone: "neutral", label: "Edibility Unknown", shareLabel: "UNKNOWN EDIBILITY", icon: "none", showPoisonHelp: false, unconfirmed: false };
  }
  // Medicinal and any other label: shown as given, never green.
  return { tone: "neutral", label: raw, shareLabel: raw.toUpperCase().slice(0, 24), icon: "none", showPoisonHelp: false, unconfirmed: false };
}

/** Tailwind classes per tone, shared by the card and the panel. */
export const TONE_CLASSES: Record<EdibilityTone, { box: string; text: string; icon: string }> = {
  danger: { box: "bg-red-600/15 border border-red-500/30", text: "text-red-400", icon: "text-red-500" },
  caution: { box: "bg-amber-600/15 border border-amber-500/30", text: "text-amber-300", icon: "text-amber-400" },
  safe: { box: "bg-green-600/15 border border-green-500/30", text: "text-green-400", icon: "text-green-500" },
  neutral: { box: "bg-muted/50 border border-border/50", text: "text-muted-foreground", icon: "text-muted-foreground" },
};

/** Share-image pill colours per tone. */
export const TONE_SHARE: Record<EdibilityTone, { bg: string; fg: string }> = {
  danger: { bg: "#dc2626", fg: "#ffffff" },
  caution: { bg: "#d97706", fg: "#ffffff" },
  safe: { bg: "#16a34a", fg: "#ffffff" },
  neutral: { bg: "#3a5a3a", fg: "#f0e4cc" },
};
