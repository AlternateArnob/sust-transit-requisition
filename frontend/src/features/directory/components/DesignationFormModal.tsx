import { useState } from "react";

import { errorMessage, fieldErrors } from "@/shared/api/client";
import type { DirectoryDesignation } from "@/shared/api/directoryAdmin";
import Button from "@/shared/ui/Button";
import ErrorBanner from "@/shared/ui/ErrorBanner";
import Input from "@/shared/ui/Input";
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
          <Input type="text" value={name} onChange={(event) => setName(event.target.value)} />
        </label>

        <ErrorBanner>{error}</ErrorBanner>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : designation ? "Save Changes" : "Add designation"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
