import { GA_ID } from "./analytics-config";
type Gtag = (...args: unknown[]) => void;

export function track(event: string, metadata?: Record<string, unknown>) {
  fetch("/api/track", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ event, metadata }),
  }).catch(() => {});
  // Mirror to Google Analytics 4 when it is configured (respects consent mode).
  const g = (globalThis as { gtag?: Gtag }).gtag;
  if (g && GA_ID) {
    const params: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(metadata || {})) if (["string", "number", "boolean"].includes(typeof v)) params[k] = v;
    g("event", event, params);
  }
}
