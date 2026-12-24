"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getQuota, type QuotaInfo } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";

export function useQuota() {
  const { user } = useAuth();
  // The scans left belong to a person on a plan, so every answer is kept with who it was for.
  const who = user ? `${user.id}:${user.tier}` : "guest";
  const [answer, setAnswer] = useState<{ who: string; quota: QuotaInfo } | null>(null);
  const current = useRef(who);
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const askedFor = current.current;
    const request = ++latest.current;
    try {
      const quota = await getQuota();
      // Drop a late answer, and one the server gave for somebody else.
      if (request !== latest.current || askedFor !== current.current) return;
      if ((quota.tier === "anonymous") !== (askedFor === "guest")) return;
      setAnswer({ who: askedFor, quota });
    } catch {
      // Silently fail — quota display is non-critical
    }
  }, []);

  // Ask again after signing up, in or out, and when the plan changes.
  useEffect(() => {
    current.current = who;
    refresh();
  }, [refresh, who]);

  // Until this person's own answer arrives, show nothing rather than the last person's.
  // The server still checks the real count on every scan.
  const quota = answer?.who === who ? answer.quota : null;
  const remaining = quota && quota.limit !== null ? Math.max(0, quota.limit - quota.used) : null;
  const knownTier = user ? (user.tier === "pro_lifetime" ? "pro" : user.tier) : "anonymous";

  return {
    tier: quota?.tier ?? knownTier,
    used: quota?.used ?? 0,
    limit: quota?.limit ?? null,
    remaining,
    resetsAt: quota?.resetsAt ?? null,
    reason: quota?.reason ?? null,
    refresh,
  };
}
