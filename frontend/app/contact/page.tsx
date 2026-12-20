import Link from "next/link";
import { Container } from "@/components/layout/container";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Contact Orangutany",
  description:
    "How to reach Orangutany: support, feedback, privacy requests, corrections to the mushroom guide, and press.",
  alternates: { canonical: "/contact" },
};

const mail = "text-primary hover:underline";

export default function ContactPage() {
  return (
    <section className="py-16">
      <Container className="max-w-3xl">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-bold text-primary hover:underline mb-6">
          ← Back to Home
        </Link>
        <article className="prose prose-invert max-w-none space-y-6 text-foreground/80">
          <h1 className="font-[family-name:var(--font-heading)] text-3xl font-bold text-foreground">Contact us</h1>
          <p className="text-lg leading-relaxed">
            Orangutany is a small team in Canada. Email is the best way to reach us; we usually reply within two
            business days.
          </p>

          <h2 className="text-xl font-semibold text-foreground">Support and accounts</h2>
          <p>
            Questions about scans, your account, Pro or a refund:{" "}
            <a href="mailto:support@orangutany.com" className={mail}>support@orangutany.com</a>. Please include the
            email address on your account.
          </p>

          <h2 className="text-xl font-semibold text-foreground">Privacy requests</h2>
          <p>
            To see, correct or delete your data, email{" "}
            <a href="mailto:support@orangutany.com" className={mail}>support@orangutany.com</a> with the subject
            &ldquo;Privacy request&rdquo;. See our <Link href="/privacy" className={mail}>Privacy Policy</Link>.
          </p>

          <h2 className="text-xl font-semibold text-foreground">Corrections to the guide</h2>
          <p>
            Spotted a mistake on a species page, a photo credit or a look-alike? Tell us at{" "}
            <a href="mailto:support@orangutany.com" className={mail}>support@orangutany.com</a> with the page link.
            Safety corrections are fixed first.
          </p>

          <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4">
            <p className="m-0 font-semibold text-foreground">Mushroom poisoning is an emergency.</p>
            <p className="m-0">
              Do not email us. Call your poison centre or emergency number now. United States: 1-800-222-1222.
              Ontario: 1-800-268-9017. Elsewhere in Canada: your provincial poison centre.
            </p>
          </div>

          <p>
            You can also read <Link href="/about" className={mail}>about Orangutany</Link>, our{" "}
            <Link href="/terms" className={mail}>Terms</Link> and our{" "}
            <Link href="/refund" className={mail}>Refund Policy</Link>.
          </p>
        </article>
      </Container>
    </section>
  );
}
