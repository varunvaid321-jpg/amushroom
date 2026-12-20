import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { LearnContent } from "./learn-content";
import { articlesMeta } from "@/lib/learn-articles";

export const metadata: Metadata = {
  title: "Learn About Mushrooms",
  description:
    "Educational guides on mushroom identification, anatomy, ecology, foraging safety, and the fascinating world of fungi. Free resources for beginners and experienced foragers.",
  alternates: { canonical: "/learn" },
};

const articles = articlesMeta;

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "CollectionPage",
  name: "Learn About Mushrooms",
  description:
    "Educational guides on mushroom identification, anatomy, ecology, foraging safety, and the fascinating world of fungi.",
  url: "https://orangutany.com/learn",
  isPartOf: { "@id": "https://orangutany.com/#website" },
  publisher: { "@id": "https://orangutany.com/#organization" },
  mainEntity: {
    "@type": "ItemList",
    itemListElement: articles.map((a, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `https://orangutany.com/learn/${a.slug}`,
      name: a.title,
    })),
  },
};

export default function LearnPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      {/* The interactive list reads the URL (useSearchParams), so it renders only in the browser.
          The fallback is a full server-rendered list, so crawlers and no-JS visitors see every article. */}
      <Suspense fallback={<LearnFallback />}>
        <LearnContent articles={articles} />
      </Suspense>
    </>
  );
}

function LearnFallback() {
  return (
    <section className="py-16">
      <div className="mx-auto max-w-5xl px-4">
        <h1 className="font-[family-name:var(--font-heading)] text-3xl font-bold text-foreground">
          Learn About Mushrooms
        </h1>
        <p className="mt-3 text-muted-foreground">
          Guides on mushroom identification, anatomy, ecology and foraging safety, for beginners and experienced
          foragers.
        </p>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {articles.map((a) => (
            <li key={a.slug} className="rounded-xl border border-border/40 bg-card/40 p-4">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">{a.category}</p>
              <Link href={`/learn/${a.slug}`} className="mt-1 block font-semibold text-foreground hover:text-primary">
                {a.title}
              </Link>
              <p className="mt-2 text-sm text-muted-foreground">{a.summary}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
