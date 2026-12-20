"use client";

import { useEffect, useRef } from "react";
import { Check, Crown, X } from "lucide-react";

export type Plan = "monthly" | "lifetime";

/** Same Pro benefits for both plans; only the way you pay differs. */
export const PRO_BENEFITS = [
  "Scan to your heart's content",
  "Instant AI identification",
  "Full edibility and look-alike details",
  "Priority support",
];

export const SAME_BENEFITS_NOTE = "Both plans include the same Pro benefits. Only the way you pay is different.";

const PLAN_TEXT: Record<Plan, { name: string; price: string; how: string; cta: string }> = {
  lifetime: { name: "Pro Lifetime", price: "US$49.99", how: "One payment. Yours forever, no monthly charges.", cta: "Continue to payment (US$49.99 once)" },
  monthly: { name: "Pro Monthly", price: "US$7.99 / month", how: "Billed monthly. Cancel anytime.", cta: "Continue to payment (US$7.99 / month)" },
};

/**
 * Confirmation shown before anyone is sent to Stripe (Varun, Dec 20 2026): the visitor stays on the
 * page, sees exactly which plan and what it includes, and only "Continue" goes to payment.
 */
export function CheckoutConfirm({ plan, onConfirm, onCancel }: { plan: Plan; onConfirm: () => void; onCancel: () => void }) {
  const t = PLAN_TEXT[plan];
  const panel = useRef<HTMLDivElement>(null);
  // Focus starts inside the confirmation (Doof #108), stays inside while it is open and goes back
  // to the button that opened it when it closes (Doof #113).
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    return () => { if (opener && document.contains(opener)) opener.focus(); };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { onCancel(); return; }
      if (e.key !== "Tab" || !panel.current) return;
      const items = Array.from(panel.current.querySelectorAll<HTMLElement>("button, a[href]"));
      if (!items.length) return;
      // Move focus ourselves (Safari skips buttons on Tab by default), cycling within the box.
      e.preventDefault();
      const i = items.indexOf(document.activeElement as HTMLElement);
      const next = i === -1 ? (e.shiftKey ? items.length - 1 : 0) : (i + (e.shiftKey ? -1 : 1) + items.length) % items.length;
      items[next].focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center" role="dialog" aria-modal="true" aria-labelledby="checkout-confirm-title">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onCancel} />
      <div ref={panel} tabIndex={-1} className="relative mx-4 w-full max-w-sm rounded-2xl outline-none border border-border bg-background p-6 shadow-xl animate-in fade-in zoom-in-95 duration-200">
        <button onClick={onCancel} className="absolute right-4 top-4 text-muted-foreground hover:text-foreground" aria-label="Close">
          <X className="h-5 w-5" />
        </button>
        <div className="mb-4 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/15">
            <Crown className="h-6 w-6 text-primary" />
          </div>
          <h2 id="checkout-confirm-title" className="text-lg font-bold text-foreground">Become a {t.name} member?</h2>
          <p className="mt-1 text-2xl font-bold text-foreground">{t.price}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t.how}</p>
        </div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">You get</p>
        <ul className="mb-4 space-y-2">
          {PRO_BENEFITS.map((b) => (
            <li key={b} className="flex items-center gap-2.5 text-sm text-foreground/85">
              <Check className="h-4 w-4 shrink-0 text-primary" />
              {b}
            </li>
          ))}
        </ul>
        <p className="mb-5 rounded-lg bg-primary/10 px-3 py-2 text-center text-xs text-foreground/80">{SAME_BENEFITS_NOTE}</p>
        <button onClick={onConfirm} className="w-full rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
          {t.cta}
        </button>
        <button onClick={onCancel} className="mt-2 w-full rounded-lg px-4 py-2.5 text-sm text-muted-foreground hover:text-foreground">
          Not now
        </button>
        <p className="mt-3 text-center text-[11px] text-muted-foreground/60">Prices are in US dollars. Stripe shows your local currency at checkout where available.</p>
      </div>
    </div>
  );
}
