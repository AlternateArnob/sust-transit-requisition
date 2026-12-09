import { describeInUse } from "@/features/directory/utils/directoryForms";
import type { InUseDetails } from "@/shared/api/directoryAdmin";
import { ERROR_BANNER_CLASS } from "@/shared/ui/formStyles";

/** Why something cannot be switched off: who still uses it, by name. */
export default function InUseNotice({ name, details }: { name: string; details: InUseDetails }) {
  return (
    <div className={ERROR_BANNER_CLASS} role="alert">
      <p className="font-medium">{name} cannot be switched off yet. It is still used by:</p>
      <ul className="mt-1 list-disc pl-5">
        {describeInUse(details).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <p className="mt-1">Move them or end the authorities first, then try again.</p>
    </div>
  );
}
