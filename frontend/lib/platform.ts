/**
 * Platform detection for the one-codebase setup: the same orangutany.com pages run in
 * browsers and inside the Capacitor iOS/Android shells (which load https://orangutany.com).
 *
 * Native is detected two ways so it works before and after the Capacitor bridge is ready:
 *  1. window.Capacitor.isNativePlatform() (injected by the native shell)
 *  2. the user-agent tag "OrangutanyApp/<platform>" appended by capacitor.config.ts
 */
type Cap = { isNativePlatform?: () => boolean; getPlatform?: () => string };

function cap(): Cap | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { Capacitor?: Cap }).Capacitor;
}

export function isNativeApp(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (cap()?.isNativePlatform?.()) return true;
  } catch {
    /* fall through */
  }
  return /\bOrangutanyApp\//.test(navigator.userAgent || "");
}

export function nativePlatform(): "ios" | "android" | "web" {
  if (!isNativeApp()) return "web";
  const p = cap()?.getPlatform?.();
  if (p === "ios" || p === "android") return p;
  return /OrangutanyApp\/android/i.test(navigator.userAgent) ? "android" : "ios";
}
