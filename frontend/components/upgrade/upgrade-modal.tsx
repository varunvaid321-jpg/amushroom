"use client";

import { Sparkles, Zap, Shield, Loader2, X, Check, Crown } from "lucide-react";
import { useUpgrade } from "@/hooks/use-upgrade";
import { SAME_BENEFITS_NOTE } from "@/components/upgrade/checkout-confirm";
import { useAuth } from "@/hooks/use-auth";
import { canShowUpgradeCTA } from "@/lib/app-review-policy";

const BENEFITS = [
  { icon: Sparkles, text: "Scan to your heart's content" },
  { icon: Zap, text: "Instant AI identification" },
  { icon: Shield, text: "Priority support" },
  { icon: Check, text: "Full edibility and look-alike details" },
];

export function UpgradeModal() {
  const { upgradeOpen, closeUpgrade, startCheckout, checkoutLoading, redirectMessage, cancelPending } = useUpgrade();
  const { user } = useAuth();
  const isPro = user?.tier === "pro" || user?.tier === "pro_lifetime";

  // Show redirect confirmation when going to Stripe after login
  if (redirectMessage && canShowUpgradeCTA()) {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center">
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
        <div className="relative mx-4 w-full max-w-sm rounded-2xl border border-border bg-background p-6 shadow-xl text-center">
          {checkoutLoading && <Loader2 className="mx-auto mb-3 h-6 w-6 animate-spin text-primary" />}
          <p className={`text-sm font-medium ${checkoutLoading ? "text-foreground" : "text-red-400"}`}>{redirectMessage}</p>
          <button
            onClick={cancelPending}
            className="mt-4 text-xs text-muted-foreground hover:text-foreground"
          >
            Cancel and stay here
          </button>
        </div>
      </div>
    );
  }

  if (!upgradeOpen || !canShowUpgradeCTA()) return null;

  const isMonthly = user?.tier === "pro";
  const isLifetime = user?.tier === "pro_lifetime";

  // Lifetime — fully confirmed
  if (isLifetime) {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center">
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={closeUpgrade} />
        <div className="relative mx-4 w-full max-w-sm rounded-2xl border border-border bg-background p-6 shadow-xl text-center">
          <button onClick={closeUpgrade} className="absolute right-4 top-4 text-muted-foreground hover:text-foreground" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-purple-500/15">
            <Crown className="h-6 w-6 text-purple-400" />
          </div>
          <h2 className="text-lg font-bold text-foreground">You have Pro Lifetime!</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            You&apos;re set for life. No charges, no renewals — just scan away.
          </p>
          <button
            onClick={closeUpgrade}
            className="mt-5 rounded-lg bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          >
            Got it
          </button>
        </div>
      </div>
    );
  }

  // Monthly Pro — offer lifetime upgrade
  if (isMonthly) {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center">
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={closeUpgrade} />
        <div className="relative mx-4 w-full max-w-sm rounded-2xl border border-border bg-background p-6 shadow-xl text-center">
          <button onClick={closeUpgrade} className="absolute right-4 top-4 text-muted-foreground hover:text-foreground" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/15">
            <Crown className="h-6 w-6 text-primary" />
          </div>
          <h2 className="text-lg font-bold text-foreground">You&apos;re on Pro Monthly</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Switch to Pro Lifetime for a one-time payment of US$49.99 — no more monthly charges.
          </p>
          <button
            onClick={() => { closeUpgrade(); startCheckout("lifetime"); }}
            disabled={checkoutLoading}
            className="mt-5 w-full rounded-lg bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {checkoutLoading ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : "Switch to Pro Lifetime (US$49.99)"}
          </button>
          <a href="/account/billing" className="mt-3 inline-block text-xs text-muted-foreground hover:text-foreground">
            Manage billing &rarr;
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={closeUpgrade}
      />
      <div className="relative mx-4 w-full max-w-md rounded-2xl border border-border bg-background p-6 shadow-xl animate-in fade-in zoom-in-95 duration-200">
        <button
          onClick={closeUpgrade}
          className="absolute right-4 top-4 text-muted-foreground hover:text-foreground"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-5 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/15">
            <Sparkles className="h-6 w-6 text-primary" />
          </div>
          <h2 className="text-xl font-bold text-foreground">Upgrade to Pro</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            The full mushroom identification experience.
          </p>
        </div>

        <ul className="mb-6 space-y-2.5">
          {BENEFITS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-3 text-sm text-foreground/80">
              <Icon className="h-4 w-4 shrink-0 text-primary" />
              {text}
            </li>
          ))}
        </ul>

        <div className="flex flex-col gap-3 sm:flex-row">
          <PlanButton
            plan="lifetime"
            label="US$49.99"
            sublabel="Pro Lifetime · one time"
            primary
            onClick={startCheckout}
            loading={checkoutLoading}
          />
          <PlanButton
            plan="monthly"
            label="US$7.99"
            sublabel="Pro Monthly · per month"
            onClick={startCheckout}
            loading={checkoutLoading}
          />
        </div>

        <p className="mt-3 text-center text-xs font-medium text-foreground/75">{SAME_BENEFITS_NOTE}</p>

        <p className="mt-2 text-center text-[11px] text-muted-foreground/60">
          Cancel Pro Monthly anytime. Pro Lifetime is yours forever. Powered by Stripe.
        </p>
      </div>
    </div>
  );
}

function PlanButton({
  plan,
  label,
  sublabel,
  primary,
  onClick,
  loading,
}: {
  plan: "monthly" | "lifetime";
  label: string;
  sublabel: string;
  primary?: boolean;
  onClick: (plan: "monthly" | "lifetime") => void;
  loading: boolean;
}) {
  return (
    <button
      disabled={loading}
      className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl px-4 py-3.5 text-sm font-semibold transition-colors ${
        primary
          ? "bg-primary text-primary-foreground hover:bg-primary/90"
          : "border border-primary/30 text-primary hover:bg-primary/10"
      } disabled:opacity-50`}
      onClick={() => onClick(plan)}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <>
          <span className="text-base">{label}</span>
          <span
            className={`text-[11px] font-normal ${
              primary ? "text-primary-foreground/70" : "text-muted-foreground"
            }`}
          >
            {sublabel}
          </span>
        </>
      )}
    </button>
  );
}
