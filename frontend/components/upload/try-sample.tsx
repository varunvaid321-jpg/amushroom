"use client";

// "Try a sample" (Doof PRODUCT-FUN-001, preview only). An opt-in, clearly labelled demo with one "Spot the clue"
// reveal. Static files only: no scan, no account, no tracking event, no network call. Nothing shows until tapped,
// so the main scan flow is unchanged. Rendered only in builds made with NEXT_PUBLIC_TRY_SAMPLE=1.

import { useEffect, useId, useRef, useState } from "react";
import { NeverEatNote } from "@/components/results/never-eat-note";

export const TRY_SAMPLE_ENABLED = process.env.NEXT_PUBLIC_TRY_SAMPLE === "1";

export function TrySample() {
  const [open, setOpen] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const answerRef = useRef<HTMLParagraphElement>(null);
  // The text button disappears on reveal; send focus to the answer so Tab continues inside the sample, not at the page header.
  const focusAnswerNext = useRef(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const clueRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  // On reveal, keep the photo with its highlight and the explanation in view together (Doof #254 review): nudge
  // only as far as needed, never a jump away.
  // The sticky site header (taller on notched phones) must not cover the photo, so measure it rather than guess.
  useEffect(() => {
    const el = clueRef.current;
    if (!revealed || !el) return;
    if (focusAnswerNext.current) {
      focusAnswerNext.current = false;
      answerRef.current?.focus({ preventScroll: true });
    }
    const headerBottom = Math.max(0, document.querySelector("header")?.getBoundingClientRect().bottom ?? 0);
    const gap = 12;
    const r = el.getBoundingClientRect();
    let dy = 0;
    if (r.top < headerBottom + gap) dy = r.top - headerBottom - gap; // photo under the header: move down
    else if (r.bottom > window.innerHeight - gap) dy = Math.min(r.bottom - window.innerHeight + gap, r.top - headerBottom - gap); // answer below the fold: move up, never past the header
    if (dy) window.scrollBy({ top: dy, behavior: "smooth" });
  }, [revealed]);

  const close = () => {
    setOpen(false);
    setRevealed(false);
    toggleRef.current?.focus();
  };

  return (
    <div className="text-center">
      <button
        ref={toggleRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => (open ? close() : setOpen(true))}
        className="inline-flex min-h-11 items-center px-3 text-sm font-medium text-primary underline underline-offset-4 hover:text-primary/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
      >
        {open ? "Close the sample" : "Try a sample first"}
      </button>

      {open && (
        <section id={panelId} aria-label="Sample, not your photo" className="mt-3 rounded-2xl border border-border bg-card p-4 text-left">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sample, not your photo</p>
          <h3 className="mb-1 text-base font-semibold text-foreground">Spot the clue</h3>
          <p className="mb-3 text-sm text-muted-foreground">
            This is the underside of a chanterelle. Where would you look first to tell it from its look-alike?
          </p>
          <div className="mb-3">
            <NeverEatNote tone="strong">A photo cannot tell you a mushroom is safe. Never eat a wild mushroom based on a photo or an app.</NeverEatNote>
          </div>

          <div ref={clueRef}>

          <button
            type="button"
            onClick={() => setRevealed(true)}
            aria-label={revealed ? "Clue shown on the photo" : "Show the clue on the photo"}
            className="relative mx-auto block w-fit max-w-full overflow-hidden rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/sample/chanterelle-underside.jpg"
              width={554}
              height={548}
              alt="Underside of a chanterelle: blunt, shallow, vein-like ridges running down onto the stem"
              className="block h-auto max-h-[min(42vh,340px)] w-auto max-w-full object-contain"
            />
            {revealed && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute rounded-[50%] border-[3px] border-white shadow-[0_0_0_2px_rgba(0,0,0,0.6)]"
                style={{ left: "32%", top: "20%", width: "44%", height: "34%" }}
              />
            )}
          </button>

          {!revealed ? (
            <button
              type="button"
              onClick={() => {
                focusAnswerNext.current = true;
                setRevealed(true);
              }}
              className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-border px-4 text-sm font-semibold text-foreground hover:bg-muted/40"
            >
              Show the clue
            </button>
          ) : (
            <p ref={answerRef} tabIndex={-1} className="mt-3 rounded-md text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary" role="status">
              <strong>The ridges.</strong> They are blunt, forked and run down onto the stem, rather than thin, blade-like
              gills. It is a clue, not proof.
            </p>
          )}
          </div>


          <p className="mt-2 text-[11px] text-muted-foreground">
            Photo:{" "}
            <a className="underline" href="https://commons.wikimedia.org/wiki/File:Cantharellus_cibarius_-hym%C3%A9nium_fausses_lamelles.jpg" rel="noopener" target="_blank">
              Japonica, Wikimedia Commons
            </a>
            ,{" "}
            <a className="underline" href="https://creativecommons.org/licenses/by-sa/4.0/" rel="license noopener">CC BY-SA 4.0</a>. Not modified.
          </p>

          <button
            type="button"
            onClick={close}
            className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4"
          >
            Back to scanning
          </button>
        </section>
      )}
    </div>
  );
}
