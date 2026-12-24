"use client";

import { useCallback, useEffect, useState } from "react";
import { getQuota, type QuotaInfo } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";

export function useQuota() {
  const [quota, setQuota] = useState<QuotaInfo | null>(null);
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const refresh = useCallback(async () => {
    try {
      const data = await getQuota();
      setQuota(data);
    } catch {
      // Silently fail — quota display is non-critical
    }
  }, []);

  // Ask again after signing up, in or out: the scans left belong to the person, not the page.
  useEffect(() => {
    refresh();
  }, [refresh, userId]);

  const remaining = quota && quota.limit !== null ? Math.max(0, quota.limit - quota.used) : null;

  return {
    tier: quota?.tier ?? "anonymous",
    used: quota?.used ?? 0,
    limit: quota?.limit ?? null,
    remaining,
    resetsAt: quota?.resetsAt ?? null,
    reason: quota?.reason ?? null,
    refresh,
  };
}
