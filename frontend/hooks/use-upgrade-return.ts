"use client";

import { useCallback, useEffect, useState } from "react";
import { getMe, type User } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { trackPurchaseConversion } from "@/lib/gtag";

type Plan = "monthly" | "lifetime";
interface Started { plan: Plan; userId: number; at: number }

const KEY = "checkoutStarted";
const MAX_AGE_MS = 24 * 60 * 60 * 1000; // a Stripe checkout page works for a day
const EVERY_MS = 2000;
const TRIES = 15;

/** Called just before the browser leaves for the payment page. */
export function rememberCheckout(plan: Plan, userId: number) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ plan, userId, at: Date.now() }));
  } catch {
    // No storage: the person still gets Pro, only without the welcome line.
  }
}

function readStarted(): Started | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) || "null") as Started | null;
    const ok = s && (s.plan === "monthly" || s.plan === "lifetime") && Date.now() - s.at < MAX_AGE_MS;
    return ok ? s : null;
  } catch {
    return null;
  }
}

function forget() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nothing stored
  }
}

const clearAddress = () => window.history.replaceState({}, "", "/");
const hasPlan = (tier: string, plan: Plan) => tier === "pro_lifetime" || (plan === "monthly" && tier === "pro");

/**
 * What to say after the payment page sends someone back to /?upgraded=1.
 * That address proves nothing: anybody can open it. We speak up only if this tab really left for the payment page,
 * and say "Welcome to Pro" only when the server says this account has the plan that was picked.
 */
export function useUpgradeReturn() {
  const { user, loading, refresh } = useAuth();
  const [started, setStarted] = useState<Started | null>(null);
  const [tries, setTries] = useState(0);
  const [welcome, setWelcome] = useState(false);

  useEffect(() => {
    const back = new URLSearchParams(window.location.search).get("upgraded") === "1";
    const s = back ? readStarted() : null;
    if (s) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- storage and address exist only in the browser
      setStarted(s);
      return;
    }
    // Cancelled, opened by hand, or already welcomed: nothing to announce or count.
    forget();
    if (back) clearAddress();
  }, []);

  const mine = !!started && !!user && user.id === started.userId;

  useEffect(() => {
    if (!started || loading || !user) return;
    if (!mine) {
      forget();
      clearAddress();
      return;
    }
    const settle = () => {
      forget();
      clearAddress();
      setStarted(null);
      setWelcome(true);
      trackPurchaseConversion(started.plan);
    };
    if (hasPlan(user.tier, started.plan)) {
      settle();
      return;
    }
    if (tries >= TRIES) return;
    // The payment service tells our server separately, sometimes a little later than the person returns.
    let stop = false;
    const timer = setTimeout(async () => {
      let now: User | null = user;
      try {
        now = (await getMe()).user;
      } catch {
        // Try again on the next round.
      }
      if (stop) return;
      if (!now || now.id !== user.id || now.tier !== user.tier) await refresh();
      if (!stop) setTries((n) => n + 1);
    }, EVERY_MS);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [started, loading, user, mine, tries, refresh]);

  const checkAgain = useCallback(() => setTries(0), []);
  const dismiss = useCallback(() => {
    forget();
    clearAddress();
    setStarted(null);
    setWelcome(false);
  }, []);

  const state = welcome
    ? ("welcome" as const)
    : !started
      ? null
      : !loading && !user
        ? ("signed-out" as const)
        : !loading && !mine
          ? null
          : tries >= TRIES
            ? ("not-yet" as const)
            : ("checking" as const);
  return { state, checkAgain, dismiss };
}
