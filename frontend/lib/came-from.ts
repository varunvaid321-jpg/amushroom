// Which site sent this visitor: only the other site's name (such as "google.com"), never the full address.
// Reported once, on the first page of a visit. Google does not tell websites what people searched for.
let reported = false;

export function siteName(referrer: string, search: string): string | null {
  const tag = new URLSearchParams(search).get("utm_source");
  if (tag && /^[a-z0-9._-]{1,40}$/i.test(tag)) return tag.toLowerCase();
  if (!referrer) return "direct";
  try {
    const host = new URL(referrer).hostname.toLowerCase();
    return !host || host === "orangutany.com" || host.endsWith(".orangutany.com") ? null : host.slice(0, 80);
  } catch {
    return null;
  }
}

export function cameFrom(): string | null {
  if (reported) return null;
  reported = true;
  return siteName(document.referrer, window.location.search);
}
