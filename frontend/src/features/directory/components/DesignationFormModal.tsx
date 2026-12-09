import { useState } from "react";

import { errorMessage, fieldErrors } from "@/shared/api/client";
import type { DirectoryDesignation } from "@/shared/api/directoryAdmin";
import { buttonClass } from "@/shared/ui/buttonStyles";
import { ERROR_BANNER_CLASS, INPUT_CLASS } from "@/shared/ui/formStyles";
import Modal from "@/shared/ui/Modal";

/** Add or rename a designation (a position such as "Professor"). */
export default function DesignationFormModal({
  designation,
  onSubmit,
  onClose,
}: {
  /** Present when renaming. */
  designation?: DirectoryDesignation;
  /** Rejects with the server's error (a duplicate name, ...). */
  onSubmit: (name: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const [name, setName] = useState(designation?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Name is required.");
      return;
    }
    setBusy(true);
    try {
      await onSubmit(name.trim());
    } catch (caught) {
      setError(Object.values(fieldErrors(caught))[0] ?? errorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <Modal title={designation ? `Rename ${designation.name}` : "Add designation"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-text">Name</span>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={INPUT_CLASS}
          />
        </label>

        {error ? <p className={ERROR_BANNER_CLASS}>{error}</p> : null}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={buttonClass("secondary")}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className={buttonClass("primary")}>
            {busy ? "Saving…" : designation ? "Save Changes" : "Add designation"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
