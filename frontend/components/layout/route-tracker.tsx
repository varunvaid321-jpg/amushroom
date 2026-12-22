"use client";
// Records which parts of the app get used: a page_view on every route change, and clicks on links into the
// guide (scan results, look-alikes, home cards). First-party only: goes to /api/track (and GA4 if consented).
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { track } from "@/lib/track";
import { cameFrom } from "@/lib/came-from";

export function RouteTracker() {
  const pathname = usePathname();
  useEffect(() => {
    if (pathname && !pathname.startsWith("/admin")) {
      const ref = cameFrom();
      track("page_view", ref ? { page: pathname, ref } : { page: pathname });
    }
  }, [pathname]);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a) return;
      let u: URL;
      try { u = new URL(a.href); } catch { return; }
      if (u.hostname !== "guide.orangutany.com") return;
      const section = a.closest("[data-track-section]")?.getAttribute("data-track-section") || "page";
      track("button_click", { button: "guide_link", from: window.location.pathname, section, to: u.pathname.split("/")[1] || "home" });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}
