import { useState } from "react";

import {
  useDesignationOptions,
  useUnitOptions,
} from "@/features/directory/hooks/useDirectoryAdmin";
import {
  emailDomainFor,
  emptyPersonValues,
  fieldsFor,
  personFormProblem,
  personValues,
  PROFILES,
  type PersonFormValues,
} from "@/features/directory/utils/personForm";
import { errorMessage, fieldErrors } from "@/shared/api/client";
import type { DirectoryPerson } from "@/shared/api/directoryAdmin";
import { buttonClass } from "@/shared/ui/buttonStyles";
import { ERROR_BANNER_CLASS, INPUT_CLASS, SELECT_CLASS } from "@/shared/ui/formStyles";
import Modal from "@/shared/ui/Modal";
import { profileLabel } from "@/shared/utils/profileLabel";

interface Option {
  id: number;
  name: string;
}

/** The active options, plus the person's current one when it has since been switched off. */
function withCurrent(options: Option[], current?: Option): Option[] {
  return current && !options.some((option) => option.id === current.id)
    ? [...options, current]
    : options;
}

/**
 * Add a person to the university records, or edit one. The profile decides which fields there are:
 * a student has a department and a registration number, a teacher a department and a designation,
 * a Staff/Officer an office and a designation. The email is the person's key and is only set when
 * adding.
 */
export default function PersonFormModal({
  person,
  onSubmit,
  onClose,
}: {
  /** Present when editing. */
  person?: DirectoryPerson;
  /** Rejects with the server's error (duplicate email, wrong domain, ...). */
  onSubmit: (values: PersonFormValues) => Promise<unknown>;
  onClose: () => void;
}) {
  const [values, setValues] = useState<PersonFormValues>(
    person ? personValues(person) : emptyPersonValues(),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const departments = withCurrent(useUnitOptions("Department"), person?.department);
  const offices = withCurrent(useUnitOptions("Office"), person?.office);
  const designations = withCurrent(useDesignationOptions(), person?.designation);

  const fields = fieldsFor(values.profile);
  const set = (patch: Partial<PersonFormValues>) =>
    setValues((current) => ({ ...current, ...patch }));

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const problem = personFormProblem(values, !person);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    try {
      await onSubmit(values);
    } catch (caught) {
      setError(Object.values(fieldErrors(caught))[0] ?? errorMessage(caught));
      setBusy(false);
    }
  }

  const select = (
    label: string,
    value: string,
    options: Option[],
    onChange: (next: string) => void,
  ) => (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium text-text">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={SELECT_CLASS}
      >
        <option value="">Select…</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <Modal title={person ? `Edit ${person.fullName}` : "Add person"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-text">Type</span>
          <select
            value={values.profile}
            onChange={(event) =>
              set({ profile: event.target.value as PersonFormValues["profile"] })
            }
            className={SELECT_CLASS}
          >
            {PROFILES.map((profile) => (
              <option key={profile} value={profile}>
                {profileLabel(profile)}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-text">Email</span>
          <input
            type="email"
            value={values.email}
            readOnly={Boolean(person)}
            onChange={(event) => set({ email: event.target.value })}
            placeholder={`name@${emailDomainFor(values.profile)}`}
            className={`${INPUT_CLASS} read-only:bg-neutral-bg read-only:text-text-muted`}
          />
          <span className="text-xs text-text-muted">
            {person
              ? "The email identifies the person and cannot be changed here."
              : `A ${profileLabel(values.profile)} email ends with @${emailDomainFor(values.profile)}.`}
          </span>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-text">Full name</span>
          <input
            type="text"
            value={values.fullName}
            onChange={(event) => set({ fullName: event.target.value })}
            className={INPUT_CLASS}
          />
        </label>

        {fields.department
          ? select("Department", values.departmentId, departments, (next) =>
              set({ departmentId: next }),
            )
          : null}
        {fields.office
          ? select("Office", values.officeId, offices, (next) => set({ officeId: next }))
          : null}
        {fields.designation
          ? select("Designation", values.designationId, designations, (next) =>
              set({ designationId: next }),
            )
          : null}

        {fields.registrationNumber ? (
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium text-text">Registration number</span>
            <input
              type="text"
              value={values.registrationNumber}
              onChange={(event) => set({ registrationNumber: event.target.value })}
              className={INPUT_CLASS}
            />
          </label>
        ) : null}

        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-text">Mobile number (optional)</span>
          <input
            type="tel"
            value={values.mobile}
            onChange={(event) => set({ mobile: event.target.value })}
            placeholder="01XXXXXXXXX"
            className={INPUT_CLASS}
          />
        </label>

        {error ? <p className={ERROR_BANNER_CLASS}>{error}</p> : null}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={buttonClass("secondary")}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className={buttonClass("primary")}>
            {busy ? "Saving…" : person ? "Save Changes" : "Add person"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
