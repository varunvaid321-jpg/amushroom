"use client";

import { NeverEatNote } from "./never-eat-note";
import { useEffect, useRef, useState } from "react";
import { Loader2, Microscope, Lock, ArrowLeft, BookOpen, CheckCircle2, Share2 } from "lucide-react";
import type { ScanResult } from "@/lib/scan-result";
import { shareMatchCard } from "@/lib/share-card";
import { MIN_SHOWN_SCORE, matchMargin, hasDeadlyAlternate, resultNotice } from "@/lib/edibility";
import { ProfilePanel } from "./profile-panel";
import { MatchCard } from "./match-card";
import { useAuth } from "@/hooks/use-auth";
import { useUpgrade } from "@/hooks/use-upgrade";
import { canShowUpgradeCTA } from "@/lib/app-review-policy";
import { Button } from "@/components/ui/button";
import type { NextPhoto } from "@/lib/next-photo";

interface ResultsDockProps {
  state: "idle" | "loading" | "ready";
  scan: ScanResult | null;
  qualityNotice?: string;
  isSavedScan?: boolean;
  onBackToLibrary?: () => void;
  isLoggedIn?: boolean;
  uploadStory?: string | null;
  onSaveStory?: (story: string) => Promise<void>;
  photoUrl?: string | null;
  nextPhoto?: NextPhoto | null;
  onNextPhoto?: (button: HTMLButtonElement | null) => void;
}

export function ResultsDock({
  state,
  scan,
  qualityNotice,
  isSavedScan,
  onBackToLibrary,
  isLoggedIn,
  uploadStory,
  onSaveStory,
  photoUrl,
  nextPhoto,
  onNextPhoto,
}: ResultsDockProps) {
  const { openAuthModal, user } = useAuth();
  const { openUpgrade } = useUpgrade();
  const canUpgrade = user && user.tier !== "pro" && user.tier !== "pro_lifetime";
  const [storyText, setStoryText] = useState("");
  const [storySaved, setStorySaved] = useState(false);
  const [storySaving, setStorySaving] = useState(false);
  const [storyDismissed, setStoryDismissed] = useState(false);
  const [expandedSet, setExpandedSet] = useState<Set<number>>(new Set());
  const [shareState, setShareState] = useState<"idle" | "rendering" | "downloaded" | "error">("idle");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  if (state === "idle") {
    return null;
  }

  if (state === "loading" || !scan) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-card py-16 text-center">
        <Loader2 className="mb-3 h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">
          {isSavedScan ? "Loading saved scan..." : "Analyzing your photos..."}
        </p>
      </div>
    );
  }

  // Filter: only show matches with >= 30% confidence
  const viableMatches = scan.matches.filter((m) => m.score >= MIN_SHOWN_SCORE);
  const teaser = scan.quotaExceeded && scan.quota?.tier === "anonymous";
  // The locked teaser shows only a name, so there every dangerous match is named in the notice
  const notice = resultNotice({ ...scan, mixed: scan.consistencyCheck?.likelyMixed === true }, teaser ? 0 : Math.min(viableMatches.length, 3));
  // A doubtful result never gets the "clearly ahead" wording
  const lead = (i: number) => (notice.doubtful ? -1 : matchMargin(viableMatches.map((x) => x.score), i));

  if (viableMatches.length === 0) {
    return (
      <div className="space-y-3">
        {isSavedScan && onBackToLibrary && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onBackToLibrary}
            className="text-muted-foreground hover:text-foreground -ml-1"
          >
            <ArrowLeft className="mr-1 h-4 w-4" />
            Back to Library
          </Button>
        )}
        <div className="flex flex-col items-center justify-center rounded-xl border border-border py-16 text-center">
          <Microscope className="mb-3 h-10 w-10 text-muted-foreground/40" />
          <p className="px-4 text-sm text-muted-foreground">
            {scan.notMushroom
              ? "We couldn't see a mushroom in these photos. Try one clear photo with the whole mushroom in view."
              : "No likely matches found. Try uploading clearer photos from multiple angles."}
          </p>
          <div className="mt-4 px-4"><NeverEatNote tone="strong">No match is not a safe result.{notice.danger && ` ${notice.danger}`}{scan.unreadable > 0 && " Part of the answer could not be read."} Never eat a wild mushroom based on a photo or an app.</NeverEatNote></div>
          {nextPhoto && !isSavedScan && !scan.notMushroom && (
            <div className="mt-5 px-4">
              <p className="text-sm text-muted-foreground">
                Field guides usually need {nextPhoto.why} to tell similar mushrooms apart.
              </p>
              <Button variant="outline" size="sm" className="mt-3" onClick={(e) => onNextPhoto?.(e.currentTarget)}>
                {nextPhoto.action}
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Anonymous soft wall — show teaser with blur overlay
  if (teaser) {
    const top = viableMatches[0];
    return (
      <div className="space-y-4">
        <NeverEatNote tone={notice.strong ? "strong" : "quiet"}>{notice.text}</NeverEatNote>
        <div className="relative rounded-xl border border-border bg-card overflow-hidden">
          {/* Teaser: name + confidence */}
          <div className="p-5">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="text-2xl font-bold text-foreground">{top.commonName}</h2>
                <p className="text-sm italic text-muted-foreground">{top.scientificName}</p>
              </div>
              <div className="text-3xl font-bold tabular-nums text-primary">
                {top.score}%
              </div>
            </div>
            {/* Blurred placeholder for details */}
            <div className="select-none pointer-events-none" style={{ filter: "blur(8px)" }} aria-hidden="true">
              <div className="space-y-3">
                <div className="h-4 w-3/4 rounded bg-muted/50" />
                <div className="h-4 w-1/2 rounded bg-muted/50" />
                <div className="flex gap-2">
                  <div className="h-6 w-16 rounded-full bg-muted/50" />
                  <div className="h-6 w-20 rounded-full bg-muted/50" />
                </div>
                <div className="h-20 w-full rounded bg-muted/50" />
                <div className="h-4 w-2/3 rounded bg-muted/50" />
                <div className="h-4 w-1/2 rounded bg-muted/50" />
              </div>
            </div>
          </div>
          {/* CTA overlay */}
          <div className="border-t border-border bg-card/95 p-6 text-center">
            <Lock className="mx-auto mb-3 h-6 w-6 text-muted-foreground" />
            <p className="mb-1 text-base font-semibold text-foreground">
              Full results are locked
            </p>
            <p className="mb-4 text-sm text-muted-foreground">
              {canShowUpgradeCTA()
                ? "Create a free account to unlock edibility info, traits, look-alikes, and more. Or go Pro for the full experience."
                : "Create a free account to unlock edibility info, traits, look-alikes, and more."}
            </p>
            <div className="flex flex-col items-center gap-2">
              <Button onClick={() => openAuthModal("register")} className="bg-primary text-primary-foreground hover:bg-primary/90">
                Create Free Account
              </Button>
              {canShowUpgradeCTA() && (
                <button onClick={openUpgrade} className="text-xs font-semibold text-primary hover:underline">
                  or Upgrade to Pro
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const topConfidence = viableMatches[0]?.score ?? 0;
  const showStoryPrompt = isLoggedIn && !isSavedScan && !storyDismissed && !storySaved && topConfidence >= 70 && !!onSaveStory;

  const handleSaveStory = async () => {
    if (!storyText.trim() || !onSaveStory) return;
    setStorySaving(true);
    try {
      await onSaveStory(storyText.trim());
      setStorySaved(true);
    } finally {
      setStorySaving(false);
    }
  };

  const cardCount = Math.min(viableMatches.length, 3);

  const handleShare = async () => {
    if (!photoUrl || shareState === "rendering") return;
    setShareState("rendering");
    try {
      const outcome = await shareMatchCard(viableMatches[0], photoUrl, matchMargin(viableMatches.map((x) => x.score), 0), hasDeadlyAlternate(viableMatches.slice(0, 3).map((x) => x.edible), 0));
      setShareState(outcome === "downloaded" ? "downloaded" : "idle");
    } catch {
      setShareState("error");
    }
  };

  return (
    <div className="space-y-4">
      {isSavedScan && onBackToLibrary && (
        <Button
          variant="ghost"
          size="sm"
          onClick={onBackToLibrary}
          className="text-muted-foreground hover:text-foreground -ml-1"
        >
          <ArrowLeft className="mr-1 h-4 w-4" />
          Back to Library
        </Button>
      )}
      {qualityNotice && (
        <div className="rounded-lg bg-yellow-400/10 p-3 text-sm text-yellow-200">
          {qualityNotice}
        </div>
      )}

      <div className="max-w-lg mx-auto space-y-3">
        <NeverEatNote tone={notice.strong ? "strong" : "quiet"}>{notice.text}</NeverEatNote>
      </div>

      {/* Cards — single column, panel expands directly below its card */}
      <div className="max-w-lg mx-auto space-y-3">
        {viableMatches.slice(0, 3).map((m, i) => {
          const isExpanded = expandedSet.has(i);
          return (
            <div key={i}>
              <MatchCard match={m} rank={i + 1} margin={lead(i)} alternateDeadly={hasDeadlyAlternate(viableMatches.slice(0, 3).map((x) => x.edible), i)} isExpanded={isExpanded} onToggle={() => {
                setExpandedSet(prev => { const next = new Set(prev); if (next.has(i)) next.delete(i); else next.add(i); return next; });
              }} />
              {isExpanded && (
                <div className="mt-2">
                  <ProfilePanel match={m} canShare={!notice.doubtful} rank={cardCount > 1 ? i + 1 : undefined} margin={lead(i)} alternateDeadly={hasDeadlyAlternate(viableMatches.slice(0, 3).map((x) => x.edible), i)} />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Share card — top match + user's photo composed into a branded PNG */}
      {photoUrl && !notice.doubtful && (
        <div className="max-w-lg mx-auto space-y-2">
          <Button
            variant="outline"
            onClick={handleShare}
            disabled={shareState === "rendering"}
            className="w-full border-primary/30 text-primary hover:bg-primary/10 hover:text-primary"
          >
            {shareState === "rendering" ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Share2 className="mr-2 h-4 w-4" />
            )}
            Share this find
          </Button>
          {shareState === "downloaded" && (
            <p className="text-center text-xs text-muted-foreground">
              Share card saved to your downloads.
            </p>
          )}
          {shareState === "error" && (
            <p className="text-center text-xs text-muted-foreground">
              Couldn&apos;t create the share card. Please try again.
            </p>
          )}
        </div>
      )}

      {/* Story prompt — shown after new high-confidence scans for logged-in users */}
      {showStoryPrompt && (
        <div className="rounded-xl border border-border/60 bg-card/50 p-4">
          <div className="mb-3 flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-primary/70" />
            <span className="text-sm font-medium text-foreground">Add to your foraging journal</span>
            <button
              onClick={() => setStoryDismissed(true)}
              className="ml-auto text-xs text-muted-foreground/60 hover:text-muted-foreground"
            >
              Skip
            </button>
          </div>
          <p className="mb-3 text-xs text-muted-foreground">
            Where did you find it? Anything interesting about the spot?
          </p>
          <textarea
            ref={textareaRef}
            value={storyText}
            onChange={(e) => setStoryText(e.target.value.slice(0, 500))}
            placeholder="e.g. Found a cluster at the base of an oak tree after last night's rain…"
            rows={3}
            className="w-full resize-none rounded-lg border border-border/50 bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-primary/50"
          />
          <div className="mt-2 flex items-center justify-between">
            <span className="text-xs text-muted-foreground/50">{storyText.length}/500</span>
            <Button
              size="sm"
              disabled={!storyText.trim() || storySaving}
              onClick={handleSaveStory}
              className="bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
            >
              {storySaving ? <Loader2 className="h-3 w-3 animate-spin" /> : "Save"}
            </Button>
          </div>
        </div>
      )}

      {/* Saved confirmation */}
      {storySaved && (
        <div className="flex items-center gap-2 rounded-lg border border-green-800/40 bg-green-900/20 px-4 py-3 text-sm text-green-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          Saved to your journal.
        </div>
      )}

      {/* Show/edit story when viewing a saved scan */}
      {isSavedScan && (
        <SavedStoryEditor story={uploadStory ?? null} onSave={onSaveStory} />
      )}

      {/* Upgrade nudge for free users after seeing results */}
      {canUpgrade && !isSavedScan && canShowUpgradeCTA() && (
        <button
          onClick={openUpgrade}
          className="w-full rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 text-center text-xs text-muted-foreground hover:bg-primary/10 transition-colors"
        >
          Enjoying Orangutany?{" "}
          <span className="font-semibold text-primary">Upgrade to Pro</span>
        </button>
      )}
    </div>
  );
}

function SavedStoryEditor({
  story,
  onSave,
}: {
  story: string | null;
  onSave?: (s: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(!story);
  const [text, setText] = useState(story || "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setText(story || "");
    setEditing(!story);
    setSaved(false);
  }, [story]);

  const hasChanges = text.trim() !== (story || "").trim();

  const handleSave = async () => {
    if (!text.trim() || !onSave || !hasChanges) return;
    setSaving(true);
    try {
      await onSave(text.trim());
      setSaved(true);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-border/40 bg-card/30 p-5">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-primary/60" />
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Your Journal Entry
          </span>
        </div>
        {!editing && (
          <button
            onClick={() => { setEditing(true); setSaved(false); }}
            className="text-xs text-primary/70 hover:text-primary transition-colors"
          >
            Edit
          </button>
        )}
      </div>

      {editing ? (
        <div className="space-y-2">
          <textarea
            value={text}
            onChange={(e) => { setText(e.target.value.slice(0, 500)); setSaved(false); }}
            placeholder="Where did you find it? Anything interesting about the spot?"
            rows={3}
            className="w-full resize-none rounded-lg border border-border/50 bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-primary/50"
            autoFocus
          />
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground/50">{text.length}/500</span>
            <div className="flex items-center gap-2">
              {story && (
                <button onClick={() => { setText(story); setEditing(false); setSaved(false); }} className="text-xs text-muted-foreground hover:text-foreground">
                  Cancel
                </button>
              )}
              <Button
                size="sm"
                disabled={!text.trim() || saving || !hasChanges}
                onClick={handleSave}
                className="bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
              >
                {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : "Save"}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm leading-relaxed text-foreground/80 whitespace-pre-wrap">{text}</p>
          {saved && (
            <div className="flex items-center gap-1.5 text-xs text-green-500">
              <CheckCircle2 className="h-3 w-3" /> Saved to your journal
            </div>
          )}
        </div>
      )}
    </div>
  );
}
