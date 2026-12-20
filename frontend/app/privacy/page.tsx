import { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/layout/container";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How Orangutany collects, uses and protects your information, including cookies, analytics, advertising and your choices.",
  alternates: { canonical: "/privacy" },
};

const h2 = "text-xl font-semibold text-foreground";
const ext = { target: "_blank", rel: "noopener noreferrer", className: "text-primary hover:underline" };

export default function PrivacyPage() {
  return (
    <section className="py-16">
      <Container className="max-w-3xl">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-bold text-primary hover:underline mb-6">
          ← Back to Home
        </Link>
        <article className="prose prose-invert max-w-none space-y-6 text-foreground/80">
          <h1 className="font-[family-name:var(--font-heading)] text-3xl font-bold text-foreground">
            Privacy Policy
          </h1>
          <p className="text-sm text-muted-foreground">Last updated: December 19, 2026</p>

          <p>
            This policy explains what information Orangutany (orangutany.com and guide.orangutany.com) collects,
            why, who we share it with, and the choices you have. Orangutany is operated from Canada. If you have a
            question, write to{" "}
            <a href="mailto:support@orangutany.com" className="text-primary hover:underline">support@orangutany.com</a>.
          </p>

          <h2 className={h2}>1. Information we collect</h2>
          <ul className="list-disc pl-6 space-y-2">
            <li>
              <strong>Account details</strong>, if you register: your name and email address, or the basic profile
              Google shares with us if you sign in with Google.
            </li>
            <li>
              <strong>Photos and results</strong>: the mushroom photos you upload for identification and the results
              we return. If you have an account, they are saved to your identification history.
            </li>
            <li>
              <strong>Payment status</strong>, if you buy Pro: your plan and payment status. Card details are entered
              on Stripe&apos;s checkout and are never seen or stored by us.
            </li>
            <li>
              <strong>Usage and device data</strong>: pages visited, features used, IP address, browser type, and a
              random device identifier stored in your browser. We use these for security, to apply free-scan limits
              fairly, and to understand which features are useful.
            </li>
            <li>
              <strong>Messages you send us</strong>, such as feedback or support emails.
            </li>
          </ul>

          <h2 className={h2}>2. How we use your information</h2>
          <p>
            To identify mushrooms from your photos, run your account and saved history, process Pro purchases,
            prevent abuse, send account and service emails, measure and improve the service, and show advertising
            (see section 4). We do not sell your personal information.
          </p>

          <h2 className={h2}>3. Cookies and similar technologies</h2>
          <p>
            We and our partners use cookies and browser storage to keep you signed in, remember your settings and
            consent choice, measure traffic, and serve and measure ads. You can block or delete cookies in your
            browser settings; some features, such as staying signed in, may then stop working.
          </p>
          <ul className="list-disc pl-6 space-y-2">
            <li>
              <strong>Analytics:</strong> we use Google Analytics and Cloudflare Web Analytics to count visits and
              see how pages are used. You can opt out of Google Analytics with the{" "}
              <a href="https://tools.google.com/dlpage/gaoptout" {...ext}>Google Analytics opt-out add-on</a>.
            </li>
          </ul>

          <h2 className={h2}>4. Advertising</h2>
          <p>
            We use Google AdSense to show ads on our pages. Third-party vendors, including Google, use cookies to
            serve ads based on your previous visits to this website or other websites. Google&apos;s use of
            advertising cookies enables it and its partners to serve ads to you based on your visits to our sites
            and/or other sites on the Internet.
          </p>
          <ul className="list-disc pl-6 space-y-2">
            <li>
              You can opt out of personalised advertising by visiting{" "}
              <a href="https://adssettings.google.com" {...ext}>Google Ads Settings</a>.
            </li>
            <li>
              You can opt out of some third-party vendors&apos; use of cookies for personalised advertising at{" "}
              <a href="https://www.aboutads.info/choices/" {...ext}>www.aboutads.info</a> (and, in Canada,{" "}
              <a href="https://youradchoices.ca/" {...ext}>youradchoices.ca</a>).
            </li>
            <li>
              Learn more in{" "}
              <a href="https://policies.google.com/technologies/partner-sites" {...ext}>
                how Google uses information from sites that use its services
              </a>
              .
            </li>
          </ul>
          <p>
            Visitors in the European Economic Area, the United Kingdom and Switzerland are asked for consent before
            advertising or analytics cookies are used, and can change that choice at any time through the consent
            message.
          </p>

          <h2 className={h2}>5. Who we share information with</h2>
          <p>We share information only with service providers that help us run Orangutany:</p>
          <ul className="list-disc pl-6 space-y-2">
            <li>Kindwise, which analyses the photos you upload to suggest possible species;</li>
            <li>Stripe, which processes payments;</li>
            <li>Google, for sign-in with Google, analytics and advertising;</li>
            <li>Cloudflare and Render, which host and protect our sites;</li>
            <li>Turso, which hosts our database;</li>
            <li>Resend, which delivers our emails.</li>
          </ul>
          <p>
            We may also disclose information if required by law or to protect our users and the service. These
            providers may process data outside Canada, including in the United States.
          </p>

          <h2 className={h2}>6. How long we keep it</h2>
          <p>
            We keep account data and saved identifications while your account is open. Usage records are kept only
            as long as needed for security and measurement. When you ask us to delete your account, we delete your account
            data and saved photos, except where we must keep records by law (for example, payment records).
          </p>

          <h2 className={h2}>7. Your choices and rights</h2>
          <p>
            You can ask to see, correct or delete your personal information, or withdraw consent, by emailing{" "}
            <a href="mailto:support@orangutany.com" className="text-primary hover:underline">support@orangutany.com</a>.
            Depending on where you live (for example under Canada&apos;s PIPEDA, the EU and UK GDPR, or California
            law), you may have additional rights, and you can complain to your data protection authority.
          </p>

          <h2 className={h2}>8. Children</h2>
          <p>
            Orangutany is not directed at children under 13, and we do not knowingly collect their personal
            information. If you believe a child has given us information, contact us and we will delete it.
          </p>

          <h2 className={h2}>9. Security</h2>
          <p>
            We use encrypted connections (HTTPS), access controls and reputable providers to protect your
            information. No method of transmission or storage is completely secure.
          </p>

          <h2 className={h2}>10. Changes and contact</h2>
          <p>
            We will update the date at the top when this policy changes. For any privacy question or request,
            contact{" "}
            <a href="mailto:support@orangutany.com" className="text-primary hover:underline">support@orangutany.com</a>.
          </p>
        </article>
      </Container>
    </section>
  );
}
