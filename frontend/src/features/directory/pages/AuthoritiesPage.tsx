import { useState } from "react";

import AssignAuthorityModal from "@/features/directory/components/AssignAuthorityModal";
import useAuthorities from "@/features/directory/hooks/useAuthorities";
import { authorityLabel } from "@/features/directory/utils/authorityForm";
import { errorMessage } from "@/shared/api/client";
import type { DirectoryAuthority } from "@/shared/api/directoryAdmin";
import { buttonClass } from "@/shared/ui/buttonStyles";
import {
  EMPTY_STATE_CLASS,
  ERROR_BANNER_CLASS,
  SELECT_CLASS,
  TABLE_CARD_CLASS,
  TABLE_HEAD_CLASS,
} from "@/shared/ui/formStyles";
import Modal from "@/shared/ui/Modal";
import PageTitle from "@/shared/ui/PageTitle";

const PAGE_SIZE = 20;

type StateFilter = "active" | "ended" | "all";

const formatDate = (iso: string): string => new Date(iso).toLocaleDateString();

/**
 * Approval authorities (Super Admin): who may recommend requisitions for which department or
 * office. Ended authorities stay in the list as history, with who assigned and who ended them. A
 * requisition whose unit has no active authority waits, and says so, until one is assigned here.
 */
export default function AuthoritiesPage() {
  const [page, setPage] = useState(1);
  const [state, setState] = useState<StateFilter>("active");
  const { authorities, meta, isLoading, error, assign, revoke } = useAuthorities({
    page,
    pageSize: PAGE_SIZE,
    ...(state === "all" ? {} : { isActive: state === "active" }),
  });

  const [assigning, setAssigning] = useState(false);
  const [revoking, setRevoking] = useState<DirectoryAuthority | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const totalPages = meta ? Math.max(1, Math.ceil(meta.total / meta.pageSize)) : 1;

  async function handleRevoke(authority: DirectoryAuthority) {
    setActionError(null);
    setNotice(null);
    try {
      await revoke(authority.id);
      setNotice(
        `${authority.person.fullName} is no longer ${authorityLabel(authority.type)} of ${authority.unit.name}.`,
      );
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setRevoking(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle
        title="Approval authorities"
        subtitle="Who may recommend requisitions for each department and office. A requisition whose department or office has no one assigned shows “Waiting for authority assignment” until you assign someone here."
        actions={
          <button
            type="button"
            onClick={() => setAssigning(true)}
            className={buttonClass("primary")}
          >
            Assign authority
          </button>
        }
      />

      <div className="flex flex-wrap gap-3">
        <select
          value={state}
          onChange={(event) => {
            setState(event.target.value as StateFilter);
            setPage(1);
          }}
          className={SELECT_CLASS}
          aria-label="Show"
        >
          <option value="active">Current</option>
          <option value="ended">Ended</option>
          <option value="all">All, with history</option>
        </select>
      </div>

      {error ? <p className={ERROR_BANNER_CLASS}>{errorMessage(error)}</p> : null}
      {actionError ? <p className={ERROR_BANNER_CLASS}>{actionError}</p> : null}
      {notice ? (
        <p className="rounded-md border border-success-bg bg-success-bg px-3 py-2 text-sm text-success">
          {notice}
        </p>
      ) : null}

      {isLoading ? (
        <p className="text-sm text-text-muted">Loading…</p>
      ) : authorities.length === 0 ? (
        <p className={EMPTY_STATE_CLASS}>No authority found.</p>
      ) : (
        <div className={TABLE_CARD_CLASS}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className={TABLE_HEAD_CLASS}>
                <tr>
                  <th className="px-4 py-3 font-semibold">Person</th>
                  <th className="px-4 py-3 font-semibold">Authority</th>
                  <th className="px-4 py-3 font-semibold">Department / Office</th>
                  <th className="px-4 py-3 font-semibold">Assigned</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {authorities.map((authority, index) => (
                  <tr
                    key={authority.id}
                    className={`border-t border-border ${index % 2 === 1 ? "bg-surface" : "bg-white"}`}
                  >
                    <td className="px-4 py-3">
                      <div className="font-medium text-text">{authority.person.fullName}</div>
                      <div className="text-xs text-text-muted">{authority.person.email}</div>
                    </td>
                    <td className="px-4 py-3 text-text-muted">{authorityLabel(authority.type)}</td>
                    <td className="px-4 py-3 text-text-muted">{authority.unit.name}</td>
                    <td className="px-4 py-3 text-text-muted">
                      {formatDate(authority.createdAt)}
                      {authority.createdBy ? (
                        <div className="text-xs">by {authority.createdBy}</div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                          authority.isActive
                            ? "bg-success-bg text-success"
                            : "bg-error-bg text-error"
                        }`}
                      >
                        {authority.isActive ? "Current" : "Ended"}
                      </span>
                      {authority.revokedAt ? (
                        <div className="mt-1 text-xs text-text-muted">
                          {formatDate(authority.revokedAt)}
                          {authority.revokedBy ? ` by ${authority.revokedBy}` : ""}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {authority.isActive ? (
                        <button
                          type="button"
                          onClick={() => setRevoking(authority)}
                          className={buttonClass("danger", "sm")}
                        >
                          End authority
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {meta ? (
        <div className="flex items-center justify-between text-sm text-text-muted">
          <span>
            Page {meta.page} of {totalPages} · {meta.total} authorities
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((current) => current - 1)}
              className={buttonClass("secondary")}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((current) => current + 1)}
              className={buttonClass("secondary")}
            >
              Next
            </button>
          </div>
        </div>
      ) : null}

      {assigning ? (
        <AssignAuthorityModal
          onAssign={async (input) => {
            const created = await assign(input);
            setNotice(
              `${created.person.fullName} is now ${authorityLabel(created.type)} of ${created.unit.name}.`,
            );
            setAssigning(false);
          }}
          onClose={() => setAssigning(false)}
        />
      ) : null}

      {revoking ? (
        <Modal title="End this authority?" onClose={() => setRevoking(null)}>
          <div className="space-y-4">
            <p className="text-sm text-text">
              {revoking.person.fullName} will no longer be {authorityLabel(revoking.type)} of{" "}
              {revoking.unit.name}. Requisitions of that unit that are waiting for a recommendation
              will wait for a new assignment. The record stays in the history.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRevoking(null)}
                className={buttonClass("secondary")}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleRevoke(revoking)}
                className={buttonClass("danger")}
              >
                End authority
              </button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
