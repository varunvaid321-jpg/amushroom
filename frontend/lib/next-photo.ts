// Which extra photo to suggest after a scan finds no likely match (Doof DOOF-GROWTH-NEXT-PHOTO, Dec 21 2026).
// General field-guide order: the underside first, then the whole stem down to its base, then where it grows.
// This is advice about what people usually photograph, not a judgement of the user's image.
export type NextPhoto = { slot: number; action: string; why: string };

const ORDER: NextPhoto[] = [
  { slot: 1, action: "Add an underside photo", why: "the gills, pores or teeth under the cap" },
  { slot: 2, action: "Add a whole-stem photo", why: "the full stem, including its base" },
  { slot: 3, action: "Add a photo of where it grows", why: "the wood, soil or plants around it" },
];

/** First suggested slot that is still empty, or null when all of them already hold a photo. */
export function nextPhoto(filled: boolean[]): NextPhoto | null {
  return ORDER.find((o) => !filled[o.slot]) ?? null;
}
