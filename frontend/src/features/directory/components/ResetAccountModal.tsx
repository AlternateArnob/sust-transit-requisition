import { useState } from "react";

import { useDesignationOptions } from "@/features/directory/hooks/useDirectoryAdmin";
import { fieldsFor } from "@/features/directory/utils/personForm";
import { errorMessage, fieldErrors } from "@/shared/api/client";
import type { DirectoryPerson, ResetAccountInput } from "@/shared/api/directoryAdmin";
import { buttonClass } from "@/shared/ui/buttonStyles";
import { ERROR_BANNER_CLASS, INPUT_CLASS, SELECT_CLASS } from "@/shared/ui/formStyles";
import Modal from "@/shared/ui/Modal";

/**
 * For a mailbox that passes to a new holder (for example a head's office address): the record gets
 * the new holder's name, and the account loses its password, signature and mobile and has to be set
 * up again from a new email code. The person's authorities stay; old requisitions keep what they
 * recorded.
 */
export default function ResetAccountModal({
  person,
  onConfirm,
  onClose,
}: {
  person: DirectoryPerson;
  /** Resets for real; rejects with the server's error. */
  onConfirm: (input: ResetAccountInput) => Promise<unknown>;
  onClose: () => void;
}) {
  const fields = fieldsFor(person.profile);
  const designations = useDesignationOptions();
  const [fullName, setFullName] = useState("");
  const [designationId, setDesignationId] = useState(
    person.designation ? String(person.designation.id) : "",
  );
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [mobile, setMobile] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!fullName.trim()) {
      setError("Enter the new holder's full name.");
      return;
    }
    setBusy(true);
    try {
      await onConfirm({
        fullName: fullName.trim(),
        ...(fields.designation && designationId ? { designationId: Number(designationId) } : {}),
        ...(fields.registrationNumber && registrationNumber.trim()
          ? { registrationNumber: registrationNumber.trim() }
          : {}),
        ...(mobile.trim() ? { mobile: mobile.trim() } : {}),
      });
    } catch (caught) {
      setError(Object.values(fieldErrors(caught))[0] ?? errorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <Modal title={`Reset account of ${person.fullName}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm text-text">
          Use this when <strong>{person.email}</strong> now belongs to someone else. The account
          loses its password, signature and mobile and every session ends; the new holder sets it up
          again with a code sent to this email. Approval authorities stay. Existing requisitions
          keep the name they were made with.
        </p>

        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-text">New holder's full name</span>
          <input
            type="text"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            className={INPUT_CLASS}
          />
        </label>

        {fields.designation ? (
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium text-text">Designation</span>
            <select
              value={designationId}
              onChange={(event) => setDesignationId(event.target.value)}
              className={SELECT_CLASS}
            >
              <option value="">Keep the current one</option>
              {designations.map((designation) => (
                <option key={designation.id} value={designation.id}>
                  {designation.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {fields.registrationNumber ? (
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium text-text">Registration number</span>
            <input
              type="text"
              value={registrationNumber}
              onChange={(event) => setRegistrationNumber(event.target.value)}
              className={INPUT_CLASS}
            />
          </label>
        ) : null}

        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-text">Mobile number (optional)</span>
          <input
            type="tel"
            value={mobile}
            onChange={(event) => setMobile(event.target.value)}
            className={INPUT_CLASS}
          />
        </label>

        {error ? <p className={ERROR_BANNER_CLASS}>{error}</p> : null}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={buttonClass("secondary")}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className={buttonClass("danger")}>
            {busy ? "Resetting…" : "Reset account"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
