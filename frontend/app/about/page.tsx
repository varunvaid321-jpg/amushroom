import Link from "next/link";
import { Container } from "@/components/layout/container";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "About Orangutany",
  description:
    "Orangutany suggests possible matches for a mushroom photo, with distribution maps, seasonality and look-alikes. Built in Canada. Think global, forage local.",
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  return (
    <section className="py-16">
      <Container className="max-w-3xl">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-bold text-primary hover:underline mb-6">
          ← Back to Home
        </Link>
        <article className="prose prose-invert max-w-none space-y-8 text-foreground/80">
          <h1 className="font-[family-name:var(--font-heading)] text-3xl font-bold text-foreground">
            About Orangutany
          </h1>
          <p className="text-lg leading-relaxed">
            Orangutany suggests possible matches for your mushroom photos, with
            confidence scores, edibility notes and look-alikes to compare. It
            helps you learn; it never decides whether a mushroom is safe to eat.
          </p>

          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground">
              What We Offer
            </h2>
            <p>
              <strong>Photo Identification</strong> &mdash; Upload a photo of any
              mushroom and get possible species matches with a match score, the
              model&apos;s estimate of how closely your photos fit each species.
            </p>
            <p>
              <strong>Distribution Maps</strong> &mdash; See places where each species has
              been recorded. Maps show recorded observations, not a full range, and a blank
              area does not mean the species is absent. Coverage varies by region.
            </p>
            <p>
              <strong>Seasonality</strong> &mdash; See the months when each species has
              most often been recorded. These are patterns in available observations, not a
              promise of what you will find.
            </p>
            <p>
              <strong>Safety First</strong> &mdash; Edibility info, look-alike warnings,
              and the honesty to say &ldquo;not sure&rdquo; when confidence is low.
              Matches below 50% are flagged so you never get a false sense of certainty.
            </p>
          </div>

          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground">
              Think Global, Forage Local
            </h2>
            <p>
              Mushrooms don&rsquo;t respect borders. The same chanterelle
              that grows in Ontario woodlands fruits in Scandinavian forests and
              Indian hill stations. Our identification covers species from every
              continent, but foraging is always local&mdash;shaped by your climate,
              your soil, and the trees around you.
            </p>
            <p>
              That&rsquo;s why Orangutany pairs broad species knowledge with
              local context: maps of recorded observations, seasonal patterns from
              those records, and educational content that
              respects the diversity of ecosystems worldwide.
            </p>
          </div>

          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground">
              Our Mission
            </h2>
            <p>
              We&rsquo;re on a mission to make mushroom education safe, free, and
              accessible to everyone. From free educational guides and species
              databases to photo identification, we want to lower the barrier
              to understanding fungi&mdash;while never compromising on safety.
            </p>
            <p className="text-sm text-muted-foreground">
              Always verify identifications with local experts before consuming
              wild mushrooms. No app is a substitute for hands-on experience and
              expert guidance.
            </p>
          </div>

          <div className="space-y-4" id="company">
            <h2 className="text-xl font-semibold text-foreground">
              Who Runs Orangutany
            </h2>
            <p>
              Orangutany is a product of <strong>Nomadic Shepherd Limited</strong>, a Canadian
              federal corporation based in Markham, Ontario. Nomadic Shepherd Limited builds and
              operates orangutany.com, the Orangutany field guide and the Orangutany apps.
            </p>
            <p>
              Questions, privacy requests or corrections:{" "}
              <a href="mailto:support@orangutany.com" className="text-primary hover:underline">
                support@orangutany.com
              </a>{" "}
              or the <a href="/contact" className="text-primary hover:underline">contact page</a>.
            </p>
          </div>
        </article>
      </Container>
    </section>
  );
}
