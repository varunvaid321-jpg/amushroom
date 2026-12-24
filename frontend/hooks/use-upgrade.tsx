"use client";

import { createContext, useContext, useState, useCallback, useRef, useEffect, type ReactNode } from "react";
import { rememberCheckout } from "@/hooks/use-upgrade-return";
import { useAuth } from "@/hooks/use-auth";
import { createCheckoutSession } from "@/lib/api";
import { track } from "@/lib/track";
import { CheckoutConfirm } from "@/components/upgrade/checkout-confirm";

type PendingAction = { plan: "monthly" | "lifetime"; at: number } | null;
const PENDING_TTL_MS = 30 * 60 * 1000;

interface UpgradeContextType {
  openUpgrade: () => void;
  closeUpgrade: () => void;
  upgradeOpen: boolean;
  /** Start checkout — handles auth gate seamlessly */
  startCheckout: (plan: "monthly" | "lifetime") => void;
  /** Cancel a pending upgrade (after login, user can bail) */
  cancelPending: () => void;
  checkoutLoading: boolean;
  /** Message to show user during redirect */
  redirectMessage: string | null;
}

const UpgradeContext = createContext<UpgradeContextType>({
  openUpgrade: () => {},
  closeUpgrade: () => {},
  upgradeOpen: false,
  startCheckout: () => {},
  cancelPending: () => {},
  checkoutLoading: false,
  redirectMessage: null,
});

export function UpgradeProvider({ children }: { children: ReactNode }) {
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [redirectMessage, setRedirectMessage] = useState<string | null>(null);
  const pendingPlan = useRef<PendingAction>(null);
  // Plan the visitor tapped; a confirmation is shown before anything goes to Stripe.
  const [confirmPlan, setConfirmPlan] = useState<"monthly" | "lifetime" | null>(null);
  const { user, openAuthModal } = useAuth();
  const userId = user?.id;

  // Restore pending plan from sessionStorage (survives Google OAuth redirect)
  // Stored as "plan|timestamp"; only resumed within 30 minutes so nobody is surprised by a
  // payment page long after they chose a plan (Doof #108).
  useEffect(() => {
    const stored = sessionStorage.getItem("pendingUpgradePlan");
    if (!stored || pendingPlan.current) return;
    const [plan, ts] = stored.split("|");
    const fresh = Number(ts) > 0 && Date.now() - Number(ts) < PENDING_TTL_MS;
    if (fresh && (plan === "monthly" || plan === "lifetime")) pendingPlan.current = { plan, at: Number(ts) };
    else sessionStorage.removeItem("pendingUpgradePlan");
  }, []);

  // Closing sign-up without signing in means "not now": forget the plan, so a later sign-in
  // anywhere on the site never jumps to payment.
  useEffect(() => {
    const drop = () => {
      pendingPlan.current = null;
      sessionStorage.removeItem("pendingUpgradePlan");
    };
    window.addEventListener("orangutany:auth-dismissed", drop);
    return () => window.removeEventListener("orangutany:auth-dismissed", drop);
  }, []);

  const openUpgrade = useCallback(() => setUpgradeOpen(true), []);
  const closeUpgrade = useCallback(() => setUpgradeOpen(false), []);

  const doCheckout = useCallback((plan: "monthly" | "lifetime") => {
    const planLabel = plan === "lifetime" ? "Pro Lifetime (US$49.99 once)" : "Pro Monthly (US$7.99/month)";
    setRedirectMessage(`You're logged in! Taking you to checkout for ${planLabel}...`);
    setCheckoutLoading(true);
    createCheckoutSession(plan)
      .then(({ url }) => {
        if (userId) rememberCheckout(plan, userId);
        window.location.href = url;
      })
      .catch(() => {
        setCheckoutLoading(false);
        setRedirectMessage("Something went wrong starting checkout. Please try again.");
        setTimeout(() => setRedirectMessage(null), 5000);
      });
  }, [userId]);

  // Tapping a price never jumps straight to payment: it opens the confirmation first.
  const startCheckout = useCallback((plan: "monthly" | "lifetime") => {
    track("button_click", { button: "upgrade", plan });
    setUpgradeOpen(false);
    setConfirmPlan(plan);
  }, []);

  // "Continue" in the confirmation. Signed-out visitors keep their chosen plan through sign-up
  // (also across the Google redirect) and go straight to payment afterwards (Doof #62).
  const confirmCheckout = useCallback(() => {
    const plan = confirmPlan;
    setConfirmPlan(null);
    if (!plan) return;
    track("button_click", { button: "upgrade_confirm", plan });
    if (!user) {
      const at = Date.now();
      pendingPlan.current = { plan, at };
      sessionStorage.setItem("pendingUpgradePlan", `${plan}|${at}`);
      openAuthModal("register");
      return;
    }
    doCheckout(plan);
  }, [confirmPlan, user, openAuthModal, doCheckout]);

  const cancelConfirm = useCallback(() => setConfirmPlan(null), []);

  const cancelPending = useCallback(() => {
    pendingPlan.current = null;
    sessionStorage.removeItem("pendingUpgradePlan");
    setCheckoutLoading(false);
    setRedirectMessage(null);
  }, []);

  // Reset loading state when page is restored from bfcache (browser Back button)
  useEffect(() => {
    function handlePageShow(e: PageTransitionEvent) {
      if (e.persisted) {
        setCheckoutLoading(false);
        setRedirectMessage(null);
      }
    }
    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, []);

  // After login/register, if there's a pending plan, auto-checkout
  useEffect(() => {
    if (user && pendingPlan.current) {
      const { plan, at } = pendingPlan.current;
      pendingPlan.current = null;
      sessionStorage.removeItem("pendingUpgradePlan");
      // Age is checked at the moment of use, not only on page load (Doof #113).
      if (Date.now() - at < PENDING_TTL_MS) doCheckout(plan);
    }
  }, [user, doCheckout]);

  return (
    <UpgradeContext.Provider
      value={{ openUpgrade, closeUpgrade, upgradeOpen, startCheckout, cancelPending, checkoutLoading, redirectMessage }}
    >
      {children}
      {confirmPlan && <CheckoutConfirm plan={confirmPlan} onConfirm={confirmCheckout} onCancel={cancelConfirm} />}
    </UpgradeContext.Provider>
  );
}

export function useUpgrade() {
  return useContext(UpgradeContext);
}
