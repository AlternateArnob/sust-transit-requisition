import { Trash2 } from "lucide-react";
import { useState } from "react";

import { errorMessage } from "@/shared/api/client";
import Button from "@/shared/ui/Button";
import ErrorBanner from "@/shared/ui/ErrorBanner";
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
      <ErrorBanner className="mt-3">{error}</ErrorBanner>
      <div className="flex justify-end gap-2 pt-4">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button icon={Trash2} variant="danger" disabled={busy} onClick={confirm}>
          {busy ? "Deleting…" : "Delete"}
        </Button>
      </div>
    </Modal>
  );
}
