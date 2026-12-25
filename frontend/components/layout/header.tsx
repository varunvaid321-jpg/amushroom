"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Container } from "./container";
import { Menu, X, MessageSquare, BookOpen, Sparkles, Crown } from "lucide-react";
import { FeedbackModal } from "@/components/feedback/feedback-modal";
import { scrollToId } from "@/lib/scroll";
import { useUpgrade } from "@/hooks/use-upgrade";
import { Fraunces } from "next/font/google";

const wordmark = Fraunces({ subsets: ["latin"], weight: ["600"], display: "swap" });

/** Friendly first name: "varun vaid" -> "Varun"; email -> local part. Very long names end on a clean ellipsis. */
function greetingName(name?: string | null, email?: string | null): string {
  const raw = (name || "").trim() || (email || "").split("@")[0].replace(/[._-]+/g, " ");
  const first = raw.split(/\s+/)[0] || "there";
  const nice = first.charAt(0).toUpperCase() + first.slice(1);
  if (nice.length <= 18) return nice;
  const part = nice.split("-")[0];
  return part.length <= 18 ? part : part.slice(0, 17) + "…";
}
import { canShowUpgradeCTA } from "@/lib/app-review-policy";

export function Header() {
  const { user, isAdmin, loading, logout, openAuthModal } = useAuth();
  const { openUpgrade } = useUpgrade();
  const [menuOpen, setMenuOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const pathname = usePathname();
  const isHome = pathname === "/";
  const isPro = user?.tier === "pro" || user?.tier === "pro_lifetime";
  const showUpgrade = !!user && !isPro && canShowUpgradeCTA();

  function navTo(hash: string) {
    setMenuOpen(false);
    if (isHome) {
      scrollToId(hash);
    } else {
      window.location.href = `/#${hash}`;
    }
  }

  const accountItems = (u: NonNullable<typeof user>, compact: boolean) => (
            <div className={`flex items-center ${compact ? "flex-wrap justify-end gap-x-1 gap-y-1" : "gap-2"}`}>
              <span className="whitespace-nowrap text-sm font-medium text-foreground" title={u.name || u.email}>
                Hi, {greetingName(u.name, u.email)}
              </span>
              {isPro && (
                <Link
                  href="/account/billing"
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[0.6875rem] font-semibold transition-colors ${
                    u.tier === "pro_lifetime"
                      ? "bg-purple-500/15 text-purple-400 hover:bg-purple-500/25"
                      : "bg-green-500/15 text-green-400 hover:bg-green-500/25"
                  }`}
                >
                  <Crown className="h-3 w-3" />
                  <span>{u.tier === "pro_lifetime" ? "Pro Lifetime" : "Pro Monthly"}</span>
                </Link>
              )}
              {showUpgrade && (
                <button
                  onClick={openUpgrade}
                  className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-1 text-[0.6875rem] font-semibold text-primary hover:bg-primary/25 transition-colors"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>Upgrade</span>
                </button>
              )}
              {isAdmin && (
                <Link href="/admin">
                  <Button variant="ghost" size="sm" className="text-primary h-8 px-2 text-xs sm:text-sm sm:px-3">
                    Admin
                  </Button>
                </Link>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={async () => { await logout(); window.location.href = "/"; }}
                className="text-muted-foreground hover:text-foreground h-8 px-2 text-xs sm:text-sm sm:px-3"
              >
                Logout
              </Button>
            </div>
  );

  return (
    // Pinned to the top up to 125% text. Above that it scrolls away, or it would cover much of a phone screen.
    <header className="sticky top-[min(0px,1250px-62.5rem)] z-50 border-b border-border/50 bg-background pt-[env(safe-area-inset-top)]">
      <div className="@container">
      <Container className="flex h-16 items-center justify-between tight:h-auto tight:min-h-16 tight:flex-wrap tight:gap-x-3 tight:gap-y-1 tight:py-2">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            onClick={() => setMenuOpen(!menuOpen)}
            className="p-2 max-[399px]:p-1.5 text-muted-foreground hover:text-foreground transition-colors"
            aria-label="Menu"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <Link href="/" className="flex min-w-0 items-end gap-1 min-[400px]:gap-1.5 sm:gap-3 tight:flex-col tight:items-start tight:gap-1" aria-label="Orangutany Mushroom ID home">
            <Image
              src="/images/logo.png"
              alt="Orangutany"
              width={160}
              height={40}
              className="h-6 w-auto min-[400px]:h-8 sm:h-10 tight:h-6 tight:shrink-0"
              priority
            />
            <span className={`${wordmark.className} whitespace-nowrap pb-[2px] text-[0.75rem] min-[400px]:text-[0.9375rem] font-semibold leading-none text-[#f3ead6] sm:pb-[3px] sm:text-[1.5rem] tight:text-[0.75rem]`}>
              Mushroom ID
            </span>
          </Link>
          {!isHome && (
            <Link
              href="/"
              className="hidden md:inline-flex tight:hidden items-center gap-1.5 rounded-full border border-border/50 bg-muted/40 px-3 py-1 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
            >
              Back to Identify
            </Link>
          )}
          <a
            href="https://guide.orangutany.com/mushrooms"
            className="hidden md:inline-flex tight:hidden items-center gap-1.5 rounded-full border border-border/50 bg-muted/40 px-3 py-1 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
          >
            <BookOpen className="h-3.5 w-3.5" />
            Learn About Mushrooms
          </a>
        </div>
        <nav className="flex shrink-0 items-center gap-2 sm:gap-3 tight:ml-auto">
          {loading ? null : user ? (
            <div className="hidden lg:flex tight:hidden">{accountItems(user, false)}</div>
          ) : (
            <>
              <button onClick={() => openAuthModal("login")} className="hidden min-[440px]:inline text-sm text-muted-foreground hover:text-foreground">
                Log in
              </button>
              <Button size="sm" className="bg-primary text-primary-foreground hover:bg-primary/90 max-[399px]:h-8 max-[399px]:px-2.5 max-[399px]:text-xs" onClick={() => openAuthModal("register")}>
                <span className="min-[400px]:hidden">Sign up</span><span className="hidden min-[400px]:inline">Sign Up Free</span>
              </Button>
            </>
          )}
        </nav>
      </Container>
      {!loading && user && (
        <div className="lg:hidden tight:block border-t border-border/30">
          <Container className="flex justify-end py-1.5">{accountItems(user, true)}</Container>
        </div>
      )}
      </div>

      {/* Slide-down menu */}
      {menuOpen && (
        <div className="border-t border-border/50 bg-background">
          <Container>
            <nav className="flex flex-col py-3 gap-1">
              <button
                onClick={() => navTo("upload")}
                className="w-full text-left px-3 py-2.5 text-sm font-medium text-foreground/80 hover:text-foreground hover:bg-muted/30 rounded-lg transition-colors"
              >
                Scan Photo
              </button>
              {!user && (
                <button
                  onClick={() => { setMenuOpen(false); openAuthModal("login"); }}
                  className="min-[440px]:hidden w-full text-left px-3 py-2.5 text-sm font-medium text-foreground/80 hover:text-foreground hover:bg-muted/30 rounded-lg transition-colors"
                >
                  Log in
                </button>
              )}
              {canShowUpgradeCTA() && (!user || showUpgrade) && (
                <button
                  onClick={() => { setMenuOpen(false); openUpgrade(); }}
                  className="w-full text-left px-3 py-2.5 text-sm font-semibold text-primary hover:bg-primary/10 rounded-lg transition-colors flex items-center gap-2"
                >
                  <Sparkles className="h-4 w-4" />
                  Upgrade to Pro
                </button>
              )}
              <a
                href="https://guide.orangutany.com/mushrooms"
                onClick={() => setMenuOpen(false)}
                className="px-3 py-2.5 text-sm font-medium text-foreground/80 hover:text-foreground hover:bg-muted/30 rounded-lg transition-colors"
              >
                Learn About Mushrooms
              </a>
              <a
                href="https://guide.orangutany.com/news"
                onClick={() => setMenuOpen(false)}
                className="px-3 py-2.5 text-sm font-medium text-foreground/80 hover:text-foreground hover:bg-muted/30 rounded-lg transition-colors"
              >
                Mushroom news
              </a>
              <a
                href="https://guide.orangutany.com/articles/cooking-wild-mushrooms"
                onClick={() => setMenuOpen(false)}
                className="px-3 py-2.5 text-sm font-medium text-foreground/80 hover:text-foreground hover:bg-muted/30 rounded-lg transition-colors"
              >
                Mushroom recipes
              </a>
              {user && (
                <>
                  <button
                    onClick={() => navTo("library")}
                    className="w-full text-left px-3 py-2.5 text-sm font-medium text-foreground/80 hover:text-foreground hover:bg-muted/30 rounded-lg transition-colors"
                  >
                    My Identifications
                  </button>
                  <Link
                    href="/account/billing"
                    onClick={() => setMenuOpen(false)}
                    className="px-3 py-2.5 text-sm font-medium text-foreground/80 hover:text-foreground hover:bg-muted/30 rounded-lg transition-colors"
                  >
                    Account & Billing
                  </Link>
                </>
              )}
              <Link
                href="/resources"
                onClick={() => setMenuOpen(false)}
                className="px-3 py-2.5 text-sm font-medium text-foreground/80 hover:text-foreground hover:bg-muted/30 rounded-lg transition-colors"
              >
                External Resources
              </Link>
              <Link
                href="/about"
                onClick={() => setMenuOpen(false)}
                className="px-3 py-2.5 text-sm font-medium text-foreground/80 hover:text-foreground hover:bg-muted/30 rounded-lg transition-colors"
              >
                About
              </Link>
              <a
                href="https://guide.orangutany.com/newsletter"
                onClick={() => setMenuOpen(false)}
                className="px-3 py-2.5 text-sm font-medium text-foreground/80 hover:text-foreground hover:bg-muted/30 rounded-lg transition-colors"
              >
                Newsletter
              </a>
              <div className="my-1 h-px bg-border/40" />
              <button
                onClick={() => { setMenuOpen(false); setFeedbackOpen(true); }}
                className="w-full text-left px-3 py-2.5 text-sm font-medium text-primary/80 hover:text-primary hover:bg-muted/30 rounded-lg transition-colors flex items-center gap-2"
              >
                <MessageSquare className="h-4 w-4" />
                Share Feedback
              </button>
            </nav>
          </Container>
        </div>
      )}
      <FeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </header>
  );
}
