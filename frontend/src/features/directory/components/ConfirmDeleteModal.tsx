import { useState } from "react";

import { errorMessage } from "@/shared/api/client";
import { buttonClass } from "@/shared/ui/buttonStyles";
import { ERROR_BANNER_CLASS } from "@/shared/ui/formStyles";
import Modal from "@/shared/ui/Modal";

/**
 * Asks before a department, office or designation is deleted for good. `onConfirm` rejects with the
 * server's error; a refusal because something still uses the item is handled by the page, which
 * closes this box and shows who uses it.
 */
export default function ConfirmDeleteModal({
  name,
  kind,
  onConfirm,
  onClose,
}: {
  name: string;
  kind: "department" | "office" | "designation";
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (caught) {
      setError(errorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <Modal title={`Delete ${name}`} onClose={onClose}>
      <p className="text-sm text-text">
        Delete the {kind} <strong>{name}</strong> for good? This cannot be undone. If people,
        accounts or old records still refer to it, it is not deleted and you will see who uses it.
        Switch it off instead if you only want to stop using it.
      </p>
      {error ? <p className={`${ERROR_BANNER_CLASS} mt-3`}>{error}</p> : null}
      <div className="flex justify-end gap-2 pt-4">
        <button type="button" onClick={onClose} className={buttonClass("secondary")}>
          Cancel
        </button>
        <button type="button" disabled={busy} onClick={confirm} className={buttonClass("danger")}>
          {busy ? "Deleting…" : "Delete"}
        </button>
      </div>
    </Modal>
  );
}
