// Which kind of site sent this visitor: one short code from a fixed list. The other site's address, its page and any
// tag in our own address are never sent.
const SITES: [string, RegExp][] = [
  ["ai", /(^|\.)(chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com)$/],
  ["google", /(^|\.)google\.(com?\.)?[a-z]{2,3}$|^com\.google\.android\.googlequicksearchbox$/], ["bing", /(^|\.)bing\.com$/], ["duckduckgo", /(^|\.)duckduckgo\.com$/],
  ["yahoo", /(^|\.)yahoo\.(com?\.)?[a-z]{2,3}$/], ["search", /(^|\.)(ecosia\.org|baidu\.com|yandex\.[a-z]{2,3}|search\.brave\.com|startpage\.com)$/],
  ["facebook", /(^|\.)(facebook\.com|instagram\.com|fb\.com|threads\.(net|com))$/], ["reddit", /(^|\.)reddit\.com$|^com\.reddit\.frontpage$/], ["pinterest", /(^|\.)pinterest\.(com?\.)?[a-z]{2,3}$/],
  ["quora", /(^|\.)quora\.com$/], ["youtube", /(^|\.)youtube\.com$/], ["x", /^(t\.co|(www\.)?(x|twitter)\.com)$/],
];

// Reported once, on the first page of a visit.
let reported = false;

// null = came from our own site.
export function siteName(referrer: string): string | null {
  if (!referrer) return "direct";
  try {
    const host = new URL(referrer).hostname.toLowerCase();
    if (!host || host === "orangutany.com" || host.endsWith(".orangutany.com")) return null;
    return SITES.find(([, re]) => re.test(host))?.[0] ?? "other";
  } catch {
    return null;
  }
}

export function cameFrom(): string | null {
  if (reported) return null;
  reported = true;
  return siteName(document.referrer);
}
