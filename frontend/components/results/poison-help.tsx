import { PhoneCall } from "lucide-react";

const tel = "font-semibold underline whitespace-nowrap";

/**
 * Shown on hazardous matches. Order follows poison.org first aid and the Ontario Poison Centre's
 * family first-aid page: severe symptoms go to local emergency services first; any other exposure
 * goes to a poison centre straight away. UK follows nhs.uk/conditions/poisoning: suspected harm 999 or A&E,
 * unsure 111. Pets get their own route to a vet (ASPCA).
 */
export function PoisonHelp() {
  return (
    <div className="rounded-xl border border-red-700/50 bg-red-950/40 p-4" role="note">
      <p className="flex items-center gap-2 text-sm font-bold text-red-200">
        <PhoneCall className="h-4 w-4" aria-hidden="true" />
        Did someone eat it?
      </p>
      <p className="mt-1 text-sm text-foreground/90">
        If they collapse, have a seizure, have trouble breathing or cannot be woken, call emergency services now:{" "}
        <a className={tel} href="tel:911">911</a> (North America), <a className={tel} href="tel:112">112</a> (Europe),{" "}
        <a className={tel} href="tel:999">999</a> (UK).
      </p>
      <p className="mt-2 text-sm text-foreground/90">Otherwise, in North America, call a poison centre right away, even with no symptoms:</p>
      <ul className="mt-1 space-y-0.5 text-sm text-foreground">
        <li>USA Poison Control: <a className={tel} href="tel:18002221222">1-800-222-1222</a></li>
        <li>Ontario Poison Centre: <a className={tel} href="tel:18002689017">1-800-268-9017</a></li>
      </ul>
      <p className="mt-2 text-sm text-foreground/90">
        <strong>In the UK:</strong> if you think it could be harmful, call <a className={tel} href="tel:999">999</a> or go to A&amp;E
        now, even with no symptoms. If you are not sure it is harmful, call NHS <a className={tel} href="tel:111">111</a>.
      </p>
      <p className="mt-2 text-xs text-muted-foreground">Bring the mushroom or photos only if you already have them. Never delay the call.</p>
      <p className="mt-2 text-sm text-foreground/90"><strong>A pet ate it?</strong> Call your vet or an emergency vet clinic now.</p>
    </div>
  );
}
