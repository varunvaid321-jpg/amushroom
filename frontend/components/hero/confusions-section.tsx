"use client";

import { Container } from "@/components/layout/container";

type Side = { name: string; sci: string; slug: string; img: string; edibility: "edible" | "edible-with-caution" | "toxic" | "deadly"; view: string };
const G = "https://guide.orangutany.com";
const pairs: { a: Side; b: Side; compare?: string }[] = [
  { a: { name: "Golden Chanterelle", sci: "Cantharellus cibarius", slug: "cantharellus-cibarius", img: "01-field.jpg", edibility: "edible", view: "Caps in the field" },
    b: { name: "Jack O'Lantern", sci: "Omphalotus olearius", slug: "omphalotus-olearius", img: "04-group.jpg", edibility: "toxic", view: "Cluster on wood" },
    compare: "cantharellus-cibarius-vs-omphalotus-olearius" },
  { a: { name: "Common Morel", sci: "Morchella esculenta", slug: "morchella-esculenta", img: "01-solo.jpg", edibility: "edible-with-caution", view: "Whole specimen" },
    b: { name: "False Morel", sci: "Gyromitra esculenta", slug: "gyromitra-esculenta", img: "01-brain-cap.jpg", edibility: "toxic", view: "Whole specimen" },
    compare: "gyromitra-esculenta-vs-morchella-esculenta" },
  { a: { name: "Common Puffball", sci: "Lycoperdon perlatum", slug: "lycoperdon-perlatum", img: "03-single-specimen.jpg", edibility: "edible", view: "Whole specimen" },
    b: { name: "Young Death Cap", sci: "Amanita phalloides", slug: "amanita-phalloides", img: "03-young.jpg", edibility: "deadly", view: "Young, with cup at base" } },
  { a: { name: "Honey Fungus", sci: "Armillaria mellea", slug: "armillaria-mellea", img: "01-field.jpg", edibility: "edible-with-caution", view: "Field cluster" },
    b: { name: "Funeral Bell", sci: "Galerina marginata", slug: "galerina-marginata", img: "01-field.jpg", edibility: "deadly", view: "Field cluster" } },
];
const MARK = {
  edible: { t: "Edible species", c: "bg-zinc-800 text-foreground/85" },
  "edible-with-caution": { t: "! Edible with caution", c: "bg-amber-500 text-black" },
  toxic: { t: "⚠ Toxic: poisonous", c: "bg-red-600 text-white" },
  deadly: { t: "⚠ Deadly: poisonous", c: "bg-red-800 text-white" },
};

function Photo({ s }: { s: Side }) {
  const m = MARK[s.edibility];
  return (
    <figure className="min-w-0">
      <a href={`${G}/mushrooms/${s.slug}?utm_source=app&utm_medium=confusions`} target="_blank" rel="noopener noreferrer" className="relative block overflow-hidden rounded-lg bg-muted">
        {/* Every frame is filled edge to edge: a blurred copy of the same photo sits behind the
            whole, uncropped photo, so tall and wide photos look equally centred (no side bars) and
            safety features such as the death cap's cup are never cropped off. */}
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-black/40">
          <img src={`${G}/images/species/${s.slug}/${s.img}`} alt="" aria-hidden="true" loading="lazy" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-xl" />
          <img src={`${G}/images/species/${s.slug}/${s.img}`} alt={`${s.name} (${s.sci}), ${s.view.toLowerCase()}`} loading="lazy" className="relative h-full w-full object-contain object-center" />
        </div>
      </a>
      <p className={`m-0 mt-1 inline-block rounded px-1.5 py-0.5 text-[0.625rem] font-bold sm:text-[0.6875rem] ${m.c}`}>{m.t}</p>
      <figcaption className="mt-1.5 text-xs">
        <span className="font-semibold text-foreground">{s.name}</span> <span className="italic text-muted-foreground">{s.sci}</span>
        <span className="block text-muted-foreground">{s.view}</span>
      </figcaption>
    </figure>
  );
}

export function ConfusionsSection() {
  return (
    <section data-track-section="home_confusions" className="@container border-t border-border/30 py-12">
      <Container>
        <h2 className="mb-2 text-center font-[family-name:var(--font-heading)] text-xl font-semibold text-foreground sm:text-2xl">
          Common Mushroom Confusions
        </h2>
        <p className="mb-4 text-center text-sm text-muted-foreground">These mix-ups happen every season. Compare the reference photos side by side.</p>
        <p className="mx-auto mb-6 max-w-3xl rounded-lg border border-red-900/50 bg-red-950/30 px-3 py-2 text-center text-xs font-medium text-foreground/90">
          ⚠ Reference photos only. Do not use this comparison to decide whether to eat a wild mushroom.
        </p>
        <div className="mx-auto grid max-w-5xl gap-4 sm:grid-cols-2 tight:grid-cols-1">
          {pairs.map((p) => (
            <div key={p.a.slug} className="rounded-xl border border-border/50 bg-card p-3">
              <div className="grid grid-cols-2 gap-2 tight:grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))]"><Photo s={p.a} /><Photo s={p.b} /></div>
              <a
                href={p.compare ? `${G}/compare/${p.compare}?utm_source=app&utm_medium=confusions` : `${G}/mushrooms/${p.b.slug}?utm_source=app&utm_medium=confusions#look-alikes`}
                target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm font-semibold text-primary hover:underline"
              >
                {p.compare ? "See the full comparison →" : `How to tell ${p.b.name} apart →`}
              </a>
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}
