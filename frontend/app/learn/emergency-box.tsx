const tel = "whitespace-nowrap font-semibold underline underline-offset-2";

/** Who to call, in the same words as the Field Guide. Numbers checked at poison.org and infopoison.ca. */
export function EmergencyBox() {
  return (
    <section className="rounded-xl border border-red-700/50 bg-red-950/40 p-4 text-[15px] leading-relaxed text-foreground/90">
      <p className="font-bold text-red-200">If someone may have eaten a wild mushroom</p>
      <p className="mt-1">
        <strong>Call <a href="tel:911" className={tel}>911</a> (US/Canada) now</strong> if they have collapsed, have a
        seizure, have trouble breathing or cannot be woken.
      </p>
      <p className="mt-2">
        If not, <strong>call a poison centre now</strong>, even if they feel fine:
      </p>
      <ul className="mt-1 space-y-1">
        <li>US: <a href="tel:+18002221222" className={tel}>1-800-222-1222</a></li>
        <li>Canada: <a href="tel:+18447647669" className={tel}>1-844-764-7669</a></li>
        <li>Quebec: <a href="tel:+18004635060" className={tel}>1-800-463-5060</a></li>
      </ul>
      <p className="mt-2">Outside the US and Canada, call your local poison centre or emergency number.</p>
    </section>
  );
}
