"use client";

import { useState } from "react";
import Link from "next/link";
import { CookieChoicesLink } from "@/components/layout/consent-banner";
import Image from "next/image";
import { Container } from "./container";
import { FeedbackModal } from "@/components/feedback/feedback-modal";

export function Footer() {
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  return (
    <footer className="@container border-t border-border/50 py-8">
      <Container className="flex flex-col items-center gap-4 text-sm text-muted-foreground sm:flex-row sm:justify-between">
        <Image
          src="/images/logo.png"
          alt="Orangutany"
          width={96}
          height={24}
          className="h-6 w-auto opacity-70"
        />
        <div className="flex flex-wrap justify-center gap-6">
          <Link href="/about" className="hover:text-foreground transition-colors">
            About Us
          </Link>
          <a href="https://guide.orangutany.com" className="hover:text-foreground transition-colors">
            Learn
          </a>
          <Link href="/terms" className="hover:text-foreground transition-colors">
            Terms
          </Link>
          <Link href="/privacy" className="hover:text-foreground transition-colors">
            Privacy
          </Link>
          <CookieChoicesLink className="hover:text-foreground transition-colors" />
          <Link href="/contact" className="hover:text-foreground transition-colors">
            Contact
          </Link>
          <Link href="/refund" className="hover:text-foreground transition-colors">
            Refunds
          </Link>
        </div>
        <div className="flex max-w-full items-center gap-4 @max-[19rem]:flex-wrap @max-[19rem]:justify-center sm:@max-[39rem]:flex-wrap">
          <button
            onClick={() => setFeedbackOpen(true)}
            className="hover:text-foreground transition-colors"
          >
            Share Feedback
          </button>
          <a
            href="mailto:support@orangutany.com"
            className="@max-[19rem]:[overflow-wrap:anywhere] sm:@max-[39rem]:[overflow-wrap:anywhere] hover:text-foreground transition-colors"
          >
            support@orangutany.com
          </a>
        </div>
        <p className="w-full text-center text-xs text-muted-foreground/80 sm:w-auto">
          &copy; {new Date().getFullYear()} Nomadic Shepherd Limited &middot; Markham, Ontario, Canada
        </p>
      </Container>
      <FeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </footer>
  );
}
