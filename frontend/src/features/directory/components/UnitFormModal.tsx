import { useState } from "react";

import {
  isRename,
  shortCodeProblem,
  type UnitFormValues,
} from "@/features/directory/utils/directoryForms";
import { errorMessage, fieldErrors } from "@/shared/api/client";
import type { DirectoryUnit, UnitKind } from "@/shared/api/directoryAdmin";
import { buttonClass } from "@/shared/ui/buttonStyles";
import { ERROR_BANNER_CLASS, INPUT_CLASS } from "@/shared/ui/formStyles";
import Modal from "@/shared/ui/Modal";

const KIND_LABEL: Record<UnitKind, string> = { Department: "department", Office: "office" };

/**
 * Add or edit a department or office. Renaming says what it touches first: every person, account
 * and requisition that carries the old name changes with it.
 */
export default function UnitFormModal({
  kind,
  unit,
  onSubmit,
  onClose,
}: {
  kind: UnitKind;
  /** Present when editing. */
  unit?: DirectoryUnit;
  /** Rejects with the server's error (duplicate name or short code, ...). */
  onSubmit: (values: UnitFormValues) => Promise<unknown>;
  onClose: () => void;
}) {
  const [name, setName] = useState(unit?.name ?? "");
  const [shortCode, setShortCode] = useState(unit?.shortCode ?? "");
  const [school, setSchool] = useState(unit?.school ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const label = KIND_LABEL[kind];
  const codeProblem = shortCodeProblem(shortCode);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Name is required.");
      return;
    }
    if (codeProblem) {
      setError(codeProblem);
      return;
    }
    setBusy(true);
    try {
      await onSubmit({ name, shortCode, school });
    } catch (caught) {
      setError(Object.values(fieldErrors(caught))[0] ?? errorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <Modal title={unit ? `Edit ${unit.name}` : `Add ${label}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-text">Name</span>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={INPUT_CLASS}
          />
          {unit && isRename(unit, name) ? (
            <span className="text-xs text-text-muted">
              Renaming updates every person, account and requisition that uses this name.
            </span>
          ) : null}
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-text">Short code (optional)</span>
          <input
            type="text"
            value={shortCode}
            onChange={(event) => setShortCode(event.target.value)}
            placeholder="CSE"
            className={INPUT_CLASS}
          />
          <span className="text-xs text-text-muted">
            {codeProblem ?? `2 to 20 letters or digits, unique among ${label}s.`}
          </span>
        </label>

        {kind === "Department" ? (
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium text-text">School (optional)</span>
            <input
              type="text"
              value={school}
              onChange={(event) => setSchool(event.target.value)}
              className={INPUT_CLASS}
            />
          </label>
        ) : null}

        {error ? <p className={ERROR_BANNER_CLASS}>{error}</p> : null}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={buttonClass("secondary")}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className={buttonClass("primary")}>
            {busy ? "Saving…" : unit ? "Save Changes" : `Add ${label}`}
          </button>
        </div>
      </form>
    </Modal>
  );
}
