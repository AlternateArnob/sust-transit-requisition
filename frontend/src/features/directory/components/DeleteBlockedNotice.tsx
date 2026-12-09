import { Link } from "react-router-dom";

import { describeDeleteExtras, personEditPath } from "@/features/directory/utils/directoryForms";
import type { InUseDetails } from "@/shared/api/directoryAdmin";
import { ERROR_BANNER_CLASS } from "@/shared/ui/formStyles";

/**
 * Why a delete was refused, in the server's words, with the people who still use the item (up to
 * fifty) and a link to each one's edit form so they can be moved.
 */
export default function DeleteBlockedNotice({
  message,
  details,
}: {
  message: string;
  details: InUseDetails;
}) {
  const extras = describeDeleteExtras(details);
  const shown = details.people.items.length;
  return (
    <div className={ERROR_BANNER_CLASS} role="alert">
      <p className="font-medium">{message}</p>
      {shown > 0 ? (
        <ul className="mt-2 space-y-1">
          {details.people.items.map((person) => (
            <li key={person.id}>
              {person.fullName}
              {person.email ? (
                <span className="text-text-muted"> ({person.email})</span>
              ) : null}{" "}
              <Link to={personEditPath(person.id)} className="font-medium underline">
                Edit
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {details.people.total > shown ? (
        <p className="mt-1">…and {details.people.total - shown} more.</p>
      ) : null}
      {extras.length > 0 ? (
        <ul className="mt-2 list-disc pl-5">
          {extras.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
