import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { describeAuthorities } from "@/features/users/utils/accountActions";
import { errorMessage } from "@/shared/api/client";
import type { ApiUser } from "@/shared/api/types";
import { deactivateUser } from "@/shared/api/users";
import { buttonClass } from "@/shared/ui/buttonStyles";
import { ERROR_BANNER_CLASS } from "@/shared/ui/formStyles";
import Modal from "@/shared/ui/Modal";

/**
 * Deactivating an account ends its sessions at once and ends every approval authority it holds.
 * The server first reports what would end and which requisitions wait for it; the Super Admin
 * sees that before confirming.
 */
export default function DeactivateAccountModal({
  user,
  onConfirm,
  onClose,
}: {
  user: ApiUser;
  /** Deactivates for real; rejects with the server's error. */
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
}) {
  const name = user.fullName ?? user.email;
  const preview = useQuery({
    queryKey: ["users", "deactivate-preview", user.id],
    queryFn: () => deactivateUser(user.id),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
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

  const report = preview.data;

  return (
    <Modal title={`Deactivate ${name}`} onClose={onClose}>
      {preview.isLoading ? <p className="text-sm text-text-muted">Checking…</p> : null}
      {preview.error ? <p className={ERROR_BANNER_CLASS}>{errorMessage(preview.error)}</p> : null}

      {report ? (
        <div className="space-y-3 text-sm text-text">
          <p>{name} will be signed out at once and will not be able to sign in.</p>
          {report.authorities.length > 0 ? (
            <p>
              This account is head of <strong>{describeAuthorities(report.authorities)}</strong>.
              These authorities end now.
            </p>
          ) : null}
          {report.waitingRequisitions.total > 0 ? (
            <p>
              {report.waitingRequisitions.total} requisition
              {report.waitingRequisitions.total === 1 ? " is" : "s are"} waiting for a
              recommendation in {report.authorities.length === 1 ? "this unit" : "these units"}.
              They stay there, marked as waiting for an authority, until another head is assigned.
            </p>
          ) : null}
        </div>
      ) : null}

      {error ? <p className={`${ERROR_BANNER_CLASS} mt-3`}>{error}</p> : null}

      <div className="flex justify-end gap-2 pt-4">
        <button type="button" onClick={onClose} className={buttonClass("secondary")}>
          Cancel
        </button>
        <button
          type="button"
          disabled={!report || busy}
          onClick={confirm}
          className={buttonClass("danger")}
        >
          {busy ? "Deactivating…" : "Deactivate"}
        </button>
      </div>
    </Modal>
  );
}
