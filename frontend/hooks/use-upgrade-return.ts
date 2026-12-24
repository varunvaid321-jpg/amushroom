"use client";

import { useCallback, useEffect, useState } from "react";
import { getMe, type User } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";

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
    const age = Date.now() - Number(s?.at);
    const ok = s && (s.plan === "monthly" || s.plan === "lifetime") && Number.isInteger(s.userId) && age >= 0 && age < MAX_AGE_MS;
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
 * Neither that address nor our own note proves a payment: the note only says this tab left for the payment page.
 * So nothing is counted as a purchase here (the server's payment records are for that), and we only say what the
 * server confirms: this account has a Pro membership.
 */
export function useUpgradeReturn() {
  const { user, loading, refresh } = useAuth();
  const [started, setStarted] = useState<Started | null>(null);
  const [tries, setTries] = useState(0);
  const [activeFor, setActiveFor] = useState<number | null>(null);

  useEffect(() => {
    const back = new URLSearchParams(window.location.search).get("upgraded") === "1";
    const s = back ? readStarted() : null;
    if (s) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- storage and address exist only in the browser
      setStarted(s);
      return;
    }
    // Cancelled, opened by hand, or already welcomed: nothing to announce.
    forget();
    if (back) clearAddress();
  }, []);

  const mine = !!started && !!user && user.id === started.userId;

  useEffect(() => {
    if (!started || loading || !user) return;
    if (!mine) {
      // Somebody else is signed in now: drop the note for good, also if the first person comes back.
      forget();
      clearAddress();
      // eslint-disable-next-line react-hooks/set-state-in-effect -- follows a change of account
      setStarted(null);
      return;
    }
    if (hasPlan(user.tier, started.plan)) {
      forget();
      clearAddress();
      setStarted(null);
      setActiveFor(started.userId);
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
    setActiveFor(null);
  }, []);

  // Tied to the account: it goes away on sign-out, for another person, and if the membership ends.
  const active = !!user && user.id === activeFor && (user.tier === "pro" || user.tier === "pro_lifetime");
  const state = active
    ? ("active" as const)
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
