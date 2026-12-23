/**
 * Shared article metadata + body content for search indexing.
 * The full article data (with sections) lives in [slug]/page.tsx,
 * but this file provides the searchable index.
 */

export interface ArticleMeta {
  slug: string;
  title: string;
  summary: string;
  category: string;
}

export interface ArticleSearchable extends ArticleMeta {
  sections: { heading: string; body: string[] }[];
}

/** Article metadata used by the learn hub page */
export const articlesMeta: ArticleMeta[] = [
  {
    slug: "what-is-a-mushroom",
    title: "What Is a Mushroom?",
    summary:
      "Mushrooms are the visible fruiting bodies of fungi — like an iceberg, the bulk of the organism lives hidden underground. Learn how they differ from plants, how they reproduce, and why they matter.",
    category: "Basics",
  },
  {
    slug: "types-of-mushrooms",
    title: "Types of Mushrooms",
    summary:
      "From gilled mushrooms and boletes to polypores, puffballs, morels, and coral fungi — a visual guide to the major groups you'll encounter in the wild.",
    category: "Basics",
  },
  {
    slug: "mushroom-anatomy",
    title: "Mushroom Anatomy & Identification",
    summary:
      "Cap, gills, stalk, annulus, volva — understanding the parts of a mushroom is the first step to identifying what you've found. Learn how to make a spore print.",
    category: "Identification",
  },
  {
    slug: "ecology-of-fungi",
    title: "The Ecology of Fungi",
    summary:
      "Fungi are nature's recyclers, decomposing dead organic matter and forming vital partnerships with living plants. Discover the hidden network beneath the forest floor.",
    category: "Ecology",
  },
  {
    slug: "mycorrhizal-networks",
    title: "Mycorrhizal Networks: The Wood Wide Web",
    summary:
      "Over 80% of plant species host fungi in their roots. These mycorrhizal partnerships allow trees to share nutrients underground — a hidden internet connecting the forest.",
    category: "Ecology",
  },
  {
    slug: "foraging-safety",
    title: "Foraging Safety: Rules Every Beginner Must Know",
    summary:
      "Never eat a wild mushroom unless an expert has checked it in person. Learn the golden rules of foraging, deadly look-alikes, and what to do if someone may have eaten one.",
    category: "Safety",
  },
  {
    slug: "deadly-mushrooms",
    title: "Deadly Mushrooms You Must Recognize",
    summary:
      "The Destroying Angel, Death Cap, and other lethal species look deceptively innocent. Learn to identify the mushrooms that send people to hospital every year.",
    category: "Safety",
  },
  {
    slug: "edible-mushrooms-beginners",
    title: "Best Edible Mushrooms for Beginners",
    summary:
      "Chanterelles, giant puffballs, oyster mushrooms, morels and Chicken of the Woods: what they look like, and the dangerous look-alikes to know.",
    category: "Foraging",
  },
  {
    slug: "seasonal-foraging-guide",
    title: "A Seasonal Foraging Calendar",
    summary:
      "Spring morels, summer chanterelles, autumn porcini, winter oysters — know what to look for and when. A month-by-month guide to the mushroom year.",
    category: "Foraging",
  },
];

/**
 * Full article content for search indexing.
 * This duplicates section data from [slug]/page.tsx but is necessary
 * for the search engine to index body text.
 */
export const articlesSearchable: ArticleSearchable[] = [
  {
    ...articlesMeta[0],
    sections: [
      { heading: "Not a Plant, Not an Animal", body: ["A mushroom is not a plant. While plants use sunlight to produce energy through photosynthesis, fungi — like animals — cannot. They must obtain nutrients from their environment. Fungi belong to their own kingdom, separate from both plants and animals, and are in fact more closely related to animals than to plants.", "Fungi are incredibly diverse — second only to insects in total number of species. Mycologists estimate there are over a million fungal species on Earth, though only about 100,000 have been formally described. Of those, roughly 14,000 produce the visible structures we call mushrooms."] },
      { heading: "The Iceberg Analogy", body: ["Think of a mushroom like the tip of an iceberg. The mushroom you see above ground is just the reproductive structure — the fruiting body. The real organism lives hidden below the surface as a vast network of microscopic filaments called hyphae, which together form a mycelium.", "A single mycelium can spread across enormous areas underground. The largest known organism on Earth is actually a honey fungus (Armillaria ostoyae) in Oregon, whose mycelium covers over 2,400 acres and is estimated to be thousands of years old."] },
      { heading: "The Life Cycle", body: ["A fungus begins as a spore — much smaller than a plant seed, typically one-hundredth of a millimetre across. When conditions are right, the spore germinates into hyphae. Sexually compatible hyphae mate and develop into a mycelium. The mycelium feeds and grows in its substrate — soil, wood, leaf litter — until conditions trigger it to fruit, producing a mushroom.", "The mushroom's job is to produce and release spores. A single mushroom can release billions of spores into the air. The gills, pores, or teeth beneath the cap are the spore-producing surfaces. Once released, spores drift on air currents to find new substrates, and the cycle begins again."] },
      { heading: "Why Mushrooms Matter", body: ["Without fungi, life on Earth as we know it would collapse. They are nature's primary recyclers, breaking down dead organic matter and returning nutrients to the soil. Without wood-decay fungi, fallen trees would never decompose and forests would suffocate under their own dead wood.", "Fungi also form essential partnerships with living plants. Over 80% of plant species depend on mycorrhizal fungi in their roots to absorb water and nutrients. Many of our food crops, forests, and wild plants simply could not survive without their fungal partners."] },
    ],
  },
  {
    ...articlesMeta[1],
    sections: [
      { heading: "Gilled Mushrooms", body: ["The classic mushroom shape: a cap on a stalk with thin blade-like gills underneath. This is the largest and most diverse group, including edible species like the oyster mushroom, as well as deadly ones like the Destroying Angel. The gills produce and release spores. Some gilled mushrooms also have a ring (annulus) on the stalk and a cup (volva) at the base — features critical for identification."] },
      { heading: "Boletes", body: ["Boletes look similar to gilled mushrooms but instead of gills, they have a sponge-like layer of tiny tubes underneath the cap. The tube mouths appear as pores when viewed from below. The famous porcini (Boletus edulis) is a bolete. Others can make you ill, and no simple colour rule shows which ones."] },
      { heading: "Polypores (Bracket Fungi)", body: ["Polypores are tough, shelf-like fungi that grow on wood. Like boletes, they have pores, but they are typically woody or leathery in texture and lack a distinct stalk. Many are perennial, growing larger each year. Turkey Tail (Trametes versicolor) is one of the most common — look for its colourful concentric bands on dead logs."] },
      { heading: "Puffballs", body: ["Round, often white fungi that release clouds of spores when mature. Giant puffballs (Calvatia gigantea) can grow to the size of a football. As they age, the white interior turns yellow, then olive-brown with billions of powdery spores. A white inside does not show that a mushroom is a puffball or safe: deadly young Amanitas are white inside too."] },
      { heading: "Morels", body: ["Highly prized edibles with distinctive honeycomb-patterned caps. True morels (Morchella species) are hollow from top to bottom when sliced in half. They fruit in spring, often after forest fires or in disturbed soil. Beware of false morels (Gyromitra species), which have wrinkled, brain-like caps and can kill."] },
      { heading: "Other Types", body: ["The fungal world extends far beyond these common groups. Coral fungi branch upward like underwater coral. Tooth fungi have spine-like structures hanging below the cap — Lion's Mane is a spectacular example. Stinkhorns emerge from egg-like structures and produce foul-smelling slime to attract insects that spread their spores. Bird's nest fungi look like tiny cups filled with eggs. Jelly fungi are translucent and gelatinous. Cup fungi form small bowl-shaped fruiting bodies. Each group has evolved unique strategies for producing and dispersing spores."] },
    ],
  },
  {
    ...articlesMeta[2],
    sections: [
      { heading: "Parts of a Gilled Mushroom", body: ["Cap (pileus): The top of the mushroom. Note its shape (convex, flat, funnel-shaped), colour, size, surface texture (smooth, scaly, slimy), and whether the margin is smooth, lined, or wavy.", "Gills (lamellae): The blade-like structures underneath the cap where spores are produced. Note how they attach to the stalk (free, attached, running down the stalk), their spacing (crowded or distant), and their colour — which may change as the mushroom matures.", "Stalk (stipe): The stem supporting the cap. Note its colour, texture, whether it is solid or hollow, and if it has a bulbous base.", "Annulus (ring): A skirt-like remnant of tissue on the stalk, left behind as the cap expanded. Not all mushrooms have one — its presence or absence is an important identification clue.", "Volva: A cup-like structure at the very base of the stalk, often buried in soil. This is a remnant of the universal veil that enclosed the entire young mushroom. The volva is a key feature of the Amanita genus, which includes both deadly and edible species."] },
      { heading: "Making a Spore Print", body: ["Spore colour is one of the most reliable identification features. To determine it, make a spore print: cut off the cap of a mature specimen, place it gill-side down on a piece of paper (half white, half black to catch both light and dark spores), cover with a bowl, and wait several hours or overnight.", "The spores will drop onto the paper, revealing their colour. Spore colours range from white, cream, and pale yellow to pink, brown, rust, purple-brown, and black. This single piece of information can narrow down the genus of a mushroom significantly."] },
      { heading: "Field Identification Tips", body: ["Always examine multiple features: cap shape and colour, gill attachment and colour, stalk features, presence of ring or volva, spore colour, smell (some mushrooms smell like anise, meal, or radish), and habitat (what trees are nearby, what substrate is it growing on).", "Take photos from multiple angles — top of cap, underside showing gills, full stalk including the very base (dig carefully), and the surrounding environment. This is exactly what Orangutany is designed to work with.", "Remember: no single feature is enough for a confident identification. It is the combination of many features, along with habitat and season, that allows a mushroom to be identified. Even then, never eat a wild mushroom unless an expert has checked that very mushroom in person."] },
    ],
  },
  {
    ...articlesMeta[3],
    sections: [
      { heading: "Saprobes: Nature's Recyclers", body: ["Fungi that decompose dead organic matter are called saprobes. They break down everything from leaf litter and twigs to massive fallen trees. Without saprobes, dead plant material would pile up indefinitely and the nutrients locked within it would never return to the soil.", "Wood-decay fungi fall into two categories. Brown-rot fungi break down cellulose (the main component of plant cell walls), leaving behind brownish cubes of residual lignin. White-rot fungi are the only organisms on Earth capable of breaking down lignin — the tough structural molecule that gives wood its strength. Without white-rot fungi, fallen wood would persist essentially forever."] },
      { heading: "Pathogens and Parasites", body: ["Some fungi cause disease in living organisms. Fungal pathogens like Armillaria (honey fungus) can kill trees, while others attack crops, insects, or even other fungi. Parasitic fungi live on living hosts without necessarily killing them. These relationships, while seemingly destructive, play important ecological roles — they thin weak individuals, create habitats for other organisms, and drive the constant evolutionary arms race that keeps ecosystems dynamic."] },
      { heading: "Fungi as Food", body: ["Mushrooms are eaten by an enormous range of animals — from slugs, beetles, and fly larvae to squirrels, deer, and bears. Some insects have evolved remarkable farming relationships with fungi. Leaf-cutter ants harvest leaves not to eat directly, but to cultivate fungal gardens underground — the ants eat the fungus, not the leaves. Certain beetles farm fungi inside the bark of trees in a similar way."] },
      { heading: "Climate and Carbon", body: ["Fungi play a significant role in the global carbon cycle. Mycorrhizal fungi channel enormous quantities of carbon from plant photosynthesis into the soil, where it can be stored for long periods. Some researchers estimate that mycorrhizal networks transfer 5 billion tonnes of carbon underground every year. Understanding and protecting these fungal networks may be important for addressing climate change."] },
    ],
  },
  {
    ...articlesMeta[4],
    sections: [
      { heading: "What Is a Mycorrhiza?", body: ["The word mycorrhiza comes from Greek mykes (fungus) and Latin rhiza (root). A mycorrhizal fungus forms a symbiotic partnership with plant roots: the fungus provides the plant with water and mineral nutrients (especially phosphorus) that its fine hyphae can reach far better than roots alone. In return, the plant provides the fungus with sugars produced through photosynthesis.", "This is not a minor relationship — over 80% of all plant species depend on mycorrhizal fungi. Most trees in temperate forests (oaks, birches, beeches, pines) cannot thrive without their fungal partners. Many of the most prized edible mushrooms — porcini, chanterelles, truffles — are the fruiting bodies of mycorrhizal fungi."] },
      { heading: "The Underground Network", body: ["A single mycorrhizal fungus can connect to multiple trees simultaneously, forming a network that links trees of the same or even different species. These networks, sometimes called the Wood Wide Web, allow resources to flow between connected trees.", "Research has shown that large established trees (mother trees) can channel nutrients through mycorrhizal networks to smaller seedlings growing in the shade below. Trees under attack by insects may send chemical warning signals through the network to neighbouring trees, which then ramp up their own defenses. Dying trees have been observed dumping their remaining carbon into the network, effectively bequeathing their resources to their neighbours."] },
      { heading: "Ghost Plants and Cheaters", body: ["Some plants have evolved to exploit mycorrhizal networks without giving anything back. The Ghost Plant (Monotropa uniflora) is a striking example — it is completely white, lacking chlorophyll entirely. It obtains all its energy by tapping into mycorrhizal networks and siphoning sugars that the fungus obtained from green plants. Some orchids do the same during their seedling stage. These cheaters reveal how valuable the mycorrhizal network is — it is worth evolving an entirely new lifestyle to exploit it."] },
    ],
  },
  {
    ...articlesMeta[5],
    sections: [
      { heading: "The Golden Rules", body: ["1. Never eat a wild mushroom unless an expert has checked that very mushroom in person. Being sure yourself is not enough. US Poison Control says that almost everyone it helps with mushroom poisoning was sure they had picked a safe one. No app, photo or book can show that a mushroom is safe.", "2. Learn the deadly species first. Before learning which mushrooms are edible, learn which ones can kill you. Know the Destroying Angel, the Death Cap, and the deadly Galerina in your area.", "3. Learn from experienced foragers. Books and apps (including Orangutany) are valuable tools, but nothing replaces hands-on guidance from someone with years of field experience. Join a local mycological society.", "4. Do not trust a mushroom because people call it easy. Even the famous ones have dangerous look-alikes. A young Destroying Angel, which is deadly, can be mistaken for a giant puffball. A false morel, which can kill, can be mistaken for a morel. The poisonous Purple Dye Polypore can be mistaken for Chicken of the Woods.", "5. Have every single mushroom checked. Different species can grow side by side, even in one cluster."] },
      { heading: "Common Mistakes", body: ["Relying on a single feature for identification. No single characteristic — colour, shape, location — is enough. Look at many, and still have an expert check the mushroom before anyone eats it.", "Assuming that if an animal eats it, humans can too. Bite marks from slugs, insects or squirrels do not show that a mushroom is safe for people.", "Trusting folk tests. There are no reliable folk tests for edibility — no silver spoon test, no garlic test, no peeling test. Trying a small piece is not a test either, and cooking does not make a poisonous mushroom safe. These myths have contributed to poisonings.", "Assuming all mushrooms in a group are the same species. Always examine specimens individually."] },
      { heading: "If Someone May Have Eaten a Wild Mushroom", body: ["Call for help now, even if they feel fine. The emergency and poison centre numbers are at the top of this page. Do not wait for symptoms, and do not make anyone vomit.", "Say when the meal was, how much was eaten, who shared it and how each person feels. Take any leftover mushroom with you, but do not go looking for one.", "The time until people get sick does not show how bad it is. Some deadly mushrooms make people sick within two hours. The Death Cap usually takes 6 to 24 hours, and some webcaps take days or even weeks. By then the poison can already be harming the liver or the kidneys. People with Death Cap poisoning may also feel better for a day or more while the liver is still being hurt."] },
    ],
  },
  {
    ...articlesMeta[6],
    sections: [
      { heading: "Destroying Angel (Amanita virosa / A. bisporigera)", body: ["A tall, elegant, completely white mushroom that emerges from an egg-like structure in the soil. The cap can reach 12 cm across, the stalk up to 15 cm. Key features: white gills, a ring on the stalk, and a cup-like volva at the base (often buried — dig carefully to see it).", "This mushroom has killed many people. It contains amatoxins, the same group of poisons as the Death Cap. The sickness is delayed: people usually feel fine for 6 to 24 hours after the meal, while the poison can already be harming the liver. Then bad vomiting and diarrhea start. After that they may feel better for a day or more, but the liver and other organs, such as the kidneys, can stop working 3 to 5 days after the meal. Never wait for symptoms. Get help now, even if the person feels fine."] },
      { heading: "Death Cap (Amanita phalloides)", body: ["The single most deadly mushroom species in the world, responsible for the majority of fatal mushroom poisonings globally. The cap is typically olive-green to yellowish-green, though it can be pale or almost white. Like the Destroying Angel, it has white gills, a ring on the stalk, and a volva at the base.", "The Death Cap contains the same amatoxins as the Destroying Angel. It was originally a European species but has spread to other continents, likely transported with imported trees. It is particularly dangerous because it can resemble edible species like paddy straw mushrooms, leading to fatal confusion among foragers unfamiliar with the local fungi."] },
      { heading: "Deadly Galerina (Galerina marginata)", body: ["A small, brown, unremarkable-looking mushroom that grows on dead wood. It is easily overlooked or mistaken for harmless wood-decay species. Critically, it can also be confused with edible honey mushrooms or hallucinogenic Psilocybe species — with potentially fatal consequences.", "Despite its small size, Deadly Galerina contains the same amatoxins found in Destroying Angels and Death Caps. Its ordinariness is what makes it so dangerous — it does not look like a killer."] },
      { heading: "Fly Agaric (Amanita muscaria)", body: ["The iconic red-and-white fairy tale mushroom. While rarely fatal, it contains ibotenic acid and muscimol, which cause unpredictable neurological effects including confusion, delirium, and seizures. In North America, the common variety has a yellow-orange cap rather than the classic European red. Its cultural familiarity can create a false sense of safety."] },
    ],
  },
  {
    ...articlesMeta[7],
    sections: [
      { heading: "Chanterelles (Cantharellus cibarius)", body: ["Golden-yellow, funnel-shaped mushrooms with blunt, forking ridges (not true gills) running down the stalk. They have a distinctive fruity, apricot-like smell. Found on the ground in hardwood and mixed forests from summer through autumn. The ridges, the golden colour and the apricot smell are clues, not proof.", "Look-alike warning: Jack O'Lantern mushrooms (Omphalotus olearius) are poisonous. They are orange too, and they cause vomiting and stomach pain. They have true, sharp gills and grow in clusters on wood. But that wood can be buried, so they can seem to grow from soil."] },
      { heading: "Giant Puffball (Calvatia gigantea)", body: ["A round white ball that can grow bigger than a football. The inside is white at first, then turns yellow and brown. Once it is no longer pure white, it is too old to eat.", "Look-alike warning: young Amanitas start as small white balls, and some of them, such as the Destroying Angel, are deadly. Poisonous earthballs can look like small puffballs too. People cut a puffball from top to bottom to look for the outline of a cap and stalk, but that outline can be faint. A white inside does not show that a mushroom is safe."] },
      { heading: "Oyster Mushroom (Pleurotus ostreatus)", body: ["Fan-shaped mushrooms growing in overlapping shelves on dead or dying hardwood trees. White to grey-brown with white gills running down a short, off-centre stalk. They have a mild, pleasant smell. Available year-round in mild climates — they can even fruit in winter.", "Look-alike warning: Angel Wings (Pleurocybella porrigens) is thin and white and grows on conifer wood. It can kill people who have kidney disease."] },
      { heading: "Morels (Morchella species)", body: ["Honeycomb-patterned caps on a white stalk. True morels are hollow from top to bottom when cut in half. They fruit in spring, often in disturbed soil, old orchards, or recently burned areas. Never eat them raw: in 2023, 51 people got ill after eating at a restaurant in Montana, and two of them died. The likely cause was morels, above all raw ones.", "Look-alike warning: False morels (Gyromitra species) contain gyromitrin, a poison that can kill. They have wrinkled, brain-like caps and chambers inside. A hollow middle is a clue, not proof that a mushroom is safe."] },
      { heading: "Chicken of the Woods (Laetiporus sulphureus)", body: ["Bright orange-and-yellow bracket fungus growing in large shelves on trees. Young specimens are tender with a texture often compared to chicken. Found from late spring through autumn on oaks and other hardwoods.", "Look-alike warning: the poisonous Purple Dye Polypore (Hapalopilus) can be mistaken for it. Chicken of the Woods itself makes some people ill, above all raw or undercooked, and some people are allergic to it. Trying a small piece is not a safety test."] },
    ],
  },
  {
    ...articlesMeta[8],
    sections: [
      { heading: "Spring (March–May)", body: ["The mushroom year begins with morels — the most celebrated spring mushroom. Look for them in disturbed soil, old apple orchards, near dying elms, and in areas burned the previous year. Oyster mushrooms also fruit on dead wood in spring. Dryad's Saddle (Pheasant Back) appears on hardwood logs and stumps. As temperatures warm, early polypores begin appearing on fallen trees."] },
      { heading: "Summer (June–August)", body: ["Chanterelles begin appearing in mid-summer, often after warm rains, in hardwood and mixed forests. Boletes (including porcini in some regions) fruit under oaks and conifers. Chicken of the Woods makes its first appearance on hardwood trees. Amanitas (both deadly and edible species) emerge in wooded areas. Summer is also prime time for many small, often overlooked species in leaf litter and on dead wood."] },
      { heading: "Autumn (September–November)", body: ["The peak season for mushroom diversity. Hen of the Woods (Maitake) appears at the base of old oaks. Porcini and chanterelles continue. Honey mushrooms fruit in large clusters on dead wood. Giant puffballs appear in meadows and lawns. Lobster mushrooms glow orange in the forest. Lion's Mane grows on dead hardwood. Late autumn brings blewits and wood blewits in leaf litter. This is the season that rewards dedicated foragers most richly."] },
      { heading: "Winter (December–February)", body: ["The quietest season, but not entirely barren. Oyster mushrooms can fruit on dead wood even after frost. Velvet Shank (Flammulina velutipes) — the wild relative of enoki — fruits on dead hardwood in cold weather, sometimes even through snow. Turkey Tail and other tough polypores are visible year-round on logs. Winter is an excellent time to study tree bark, fallen wood, and lichen — and to plan your spring foraging routes."] },
    ],
  },
];
