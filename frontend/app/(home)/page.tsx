"use client";

import { useState } from "react";
import { Hero } from "@/components/hero/hero";
import { track } from "@/lib/track";
import { PhotoSlots } from "@/components/upload/photo-slots";
import { TrySample, TRY_SAMPLE_ENABLED } from "@/components/upload/try-sample";
import { nextPhoto, photoEvidence } from "@/lib/next-photo";
import { isNative, pickImageNative } from "@/lib/capacitor-camera";
import { UploadPanel } from "@/components/upload/upload-panel";
import { ResultsDock } from "@/components/results/results-dock";
import { HistoryTable } from "@/components/portfolio/history-table";
import { Container } from "@/components/layout/container";
import { useUploads } from "@/hooks/use-uploads";
import { useUpgradeReturn } from "@/hooks/use-upgrade-return";
import { useQuota } from "@/hooks/use-quota";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api";
import { scrollToId } from "@/lib/scroll";
import { Sparkles, X } from "lucide-react";
import { AfterScanSection } from "@/components/hero/after-scan-section";
import { ConfusionsSection } from "@/components/hero/confusions-section";
import { LearnSection } from "@/components/hero/learn-section";
import { InSeasonSection } from "@/components/hero/in-season-section";

export default function Home() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [viewingSavedScan, setViewingSavedScan] = useState(false);
  const upgrade = useUpgradeReturn();
  const uploads = useUploads();
  const quota = useQuota();
  const { user } = useAuth();
  const {
    files,
    previews,
    photoCount,
    resultsState,
    matches,
    uploadGuidance,
    consistencyCheck,
    qualityNotice,
    statusText,
    addFile,
    removeSlot,
    clearAll,
    loadSavedUpload,
    uploadStory,
    saveStory,
    quotaExceeded,
    quotaInfo,
  } = uploads;

  const quotaBlocked = quota.remaining !== null && quota.remaining <= 0;

  const handleAnalyze = async () => {
    track("button_click", { button: "analyze", photoCount: uploads.photoCount });
    try {
      await uploads.analyze();
    } catch (err) {
      if (err instanceof ApiError && err.status === 403 && err.body?.quota_exceeded) {
        // Quota exceeded — refresh quota state to update UI
      }
    }
    await quota.refresh();
    setRefreshKey((k) => k + 1);
    // On mobile, scroll to results after analysis
    if (window.innerWidth < 1024) {
      scrollToId("results");
    }
  };

  const handleLoadUpload = (uploadId: string) => {
    setViewingSavedScan(true);
    loadSavedUpload(uploadId);
    const target = window.innerWidth < 1024 ? "results" : "upload";
    scrollToId(target);
  };

  const handleBackToLibrary = () => {
    setViewingSavedScan(false);
    clearAll();
    scrollToId("library");
  };

  return (
    <>
      <Hero />
      {upgrade.state && (
        <div className="border-b border-primary/20 bg-primary/10">
          <Container>
            <div className="flex items-center justify-between gap-3 py-3">
              <p role="status" className="flex items-center gap-2 text-sm font-medium text-primary">
                <Sparkles className="h-4 w-4 shrink-0" />
                <span>
                  {upgrade.state === "active" && "Your Pro membership is active."}
                  {upgrade.state === "checking" && "Checking your membership..."}
                  {upgrade.state === "signed-out" && "Sign in to see your membership."}
                  {upgrade.state === "not-yet" && (
                    <>
                      Your membership isn&apos;t showing yet. If you paid, it can take a few minutes. Please don&apos;t pay twice.{" "}
                      <button onClick={upgrade.checkAgain} className="underline underline-offset-4">Check again</button>
                      {" or "}
                      <a href="/contact" className="underline underline-offset-4">contact us</a>.
                    </>
                  )}
                </span>
              </p>
              <button onClick={upgrade.dismiss} aria-label="Close this message" className="shrink-0 p-2 text-primary/60 hover:text-primary">
                <X className="h-4 w-4" />
              </button>
            </div>
          </Container>
        </div>
      )}
      <section id="upload" className="scroll-mt-[72px] pt-4 pb-12">
        <Container>
          <div className="grid gap-8 lg:grid-cols-[1fr,420px]">
            <div className="space-y-6">
              <PhotoSlots
                files={files}
                previews={previews}
                onAddFile={addFile}
                onRemoveSlot={removeSlot}
                disabled={resultsState === "loading"}
              />
              {/* Right under the first-photo buttons, and only while there is no photo or result yet. */}
              {TRY_SAMPLE_ENABLED && photoCount === 0 && resultsState === "idle" && <TrySample />}
              <UploadPanel
                photoCount={photoCount}
                analyzing={resultsState === "loading"}
                onAnalyze={handleAnalyze}
                onClear={clearAll}
                statusText={statusText}
                remaining={quota.remaining}
                limit={quota.limit}
                tier={quota.tier}
                quotaBlocked={quotaBlocked}
                quotaReason={quota.reason}
              />
            </div>
            <div id="results" className="scroll-mt-[72px] lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
              <ResultsDock
                state={resultsState}
                matches={matches}
                uploadGuidance={uploadGuidance}
                qualityNotice={qualityNotice}
                quotaExceeded={quotaExceeded}
                quotaTier={quotaInfo?.tier}
                isSavedScan={viewingSavedScan}
                onBackToLibrary={handleBackToLibrary}
                isLoggedIn={!!user}
                uploadStory={uploadStory}
                onSaveStory={saveStory}
                photoUrl={previews.find((p) => p) ?? null}
                nextPhoto={resultsState === "ready" ? nextPhoto(photoEvidence(), files.map((f, i) => !!f || !!previews[i])) : null}
                onNextPhoto={async (button) => {
                  const n = nextPhoto(photoEvidence(), files.map((f, i) => !!f || !!previews[i]));
                  if (!n) return;
                  // The tip goes away once there is a new photo, so focus moves on to Analyze.
                  const toAnalyze = () => requestAnimationFrame(() => document.getElementById("analyze-photos")?.focus());
                  // One deliberate tap opens the existing photo picker for that slot. Nothing is cleared and nothing
                  // is analysed until the user presses Analyze. Cancel leaves the result and returns focus here.
                  if (isNative()) {
                    const f = await pickImageNative("gallery");
                    if (f) { addFile(f, n.slot); toAnalyze(); } else button?.focus();
                    return;
                  }
                  const slot = document.getElementById(`photo-slot-${n.slot}`);
                  const input = slot?.querySelector<HTMLInputElement>("input[type=file]:not([capture])");
                  if (input) {
                    const done = new AbortController();
                    input.addEventListener("cancel", () => { done.abort(); button?.focus(); }, { signal: done.signal });
                    input.addEventListener("change", () => { done.abort(); toAnalyze(); }, { signal: done.signal });
                    input.click();
                    return;
                  }
                  // Fallback: bring the slot into view and focus its select-photo button.
                  slot?.scrollIntoView({ behavior: "smooth", block: "center" });
                  slot?.querySelector<HTMLButtonElement>(`[data-slot-add="${n.slot}"]`)?.focus({ preventScroll: true });
                }}
              />
            </div>
          </div>
        </Container>
      </section>
      <AfterScanSection />
      <InSeasonSection />
      <ConfusionsSection />
      <LearnSection />
      <div id="library" className="scroll-mt-[72px]">
        <HistoryTable onLoadUpload={handleLoadUpload} refreshKey={refreshKey} />
      </div>
    </>
  );
}
