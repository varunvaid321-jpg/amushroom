const GAP = 8;

/** Height of the sticky site header right now. It has a second row for signed-in people on phones, so it is measured. */
function headerOffset() {
  const header = document.querySelector("header");
  return (header ? header.getBoundingClientRect().height : 64) + GAP;
}

/** Scroll to an element by ID so that its top is just below the sticky header. */
export function scrollToId(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const go = () => {
    el.style.scrollMarginTop = `${headerOffset()}px`;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  };

  go();
  // The header or the page can change height during the scroll: go again if the top is still hidden behind the header.
  // Never by a relative distance: Safari adds that to a scroll that is still running and ends in the wrong place.
  setTimeout(() => {
    if (el.getBoundingClientRect().top < headerOffset() - 4) go();
  }, 600);
}
