import { Trash2 } from "lucide-react";
import { useState } from "react";

import { emailMatches } from "@/features/users/utils/accountActions";
import { errorMessage } from "@/shared/api/client";
import type { ApiUser } from "@/shared/api/types";
import Button from "@/shared/ui/Button";
import ErrorBanner from "@/shared/ui/ErrorBanner";
import Input from "@/shared/ui/Input";
import Modal from "@/shared/ui/Modal";

/**
 * Permanent delete of any account. The Super Admin types the account's email to confirm; the
 * server checks it again. An account with requisitions or slips is erased, not removed, so those
 * records keep working.
 */
export default function DeleteAccountModal({
  user,
  onConfirm,
  onClose,
}: {
  user: ApiUser;
  /** Deletes for real, with the typed email; rejects with the server's error. */
  onConfirm: (typedEmail: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const name = user.fullName ?? user.email;
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onConfirm(typed.trim());
    } catch (caught) {
      setError(errorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <Modal title={`Delete ${name}`} onClose={onClose}>
      <form onSubmit={confirm} className="space-y-3 text-sm text-text">
        <p>
          This permanently deletes the account of <strong>{name}</strong>. It cannot be undone. The
          person stays in the university records and can register again.
        </p>
        <p>
          If the account has requisitions or slips, they are kept and shown as "Deleted user"; the
          login, email, name, signature and mobile are removed.
        </p>
        <label className="flex flex-col gap-1">
          <span className="font-medium">
            Type <span className="font-mono">{user.email}</span> to confirm
          </span>
          <Input
            type="text"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
          />
        </label>

        <ErrorBanner>{error}</ErrorBanner>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            icon={Trash2}
            variant="danger"
            type="submit"
            disabled={busy || !emailMatches(typed, user.email)}
          >
            {busy ? "Deleting…" : "Delete permanently"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
