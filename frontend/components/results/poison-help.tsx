import { PhoneCall } from "lucide-react";

/** Shown on poisonous matches. Numbers are public poison-centre / emergency lines. */
export function PoisonHelp() {
  return (
    <div className="rounded-xl border border-red-700/50 bg-red-950/40 p-4" role="note">
      <p className="flex items-center gap-2 text-sm font-bold text-red-200">
        <PhoneCall className="h-4 w-4" aria-hidden="true" />
        Ate it, or a child or pet did?
      </p>
      <p className="mt-1 text-sm text-foreground/90">
        Call a poison centre now, even if there are no symptoms yet. Keep the mushroom and your photos for the doctors.
      </p>
      <ul className="mt-2 space-y-0.5 text-sm text-foreground">
        <li>Emergency: <a className="font-semibold underline whitespace-nowrap" href="tel:911">911</a> (North America), <a className="font-semibold underline whitespace-nowrap" href="tel:112">112</a> (Europe), <a className="font-semibold underline whitespace-nowrap" href="tel:999">999</a> (UK)</li>
        <li>USA Poison Control: <a className="font-semibold underline whitespace-nowrap" href="tel:18002221222">1-800-222-1222</a></li>
        <li>Ontario Poison Centre: <a className="font-semibold underline whitespace-nowrap" href="tel:18002689017">1-800-268-9017</a></li>
        <li>UK: NHS <a className="font-semibold underline whitespace-nowrap" href="tel:111">111</a></li>
      </ul>
    </div>
  );
}
