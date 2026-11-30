import { useState } from "react";

import useAuth from "@/features/auth/hooks/useAuth";
import useUsers from "@/features/users/hooks/useUsers";
import { errorMessage } from "@/shared/api/client";
import type { ApiUser } from "@/shared/api/types";
import Modal from "@/shared/ui/Modal";
import CreateAccountForm from "@/features/users/components/CreateAccountForm";
import EditAccountForm from "@/features/users/components/EditAccountForm";
import UsersTable from "@/features/users/components/UsersTable";
import { buttonClass } from "@/shared/ui/buttonStyles";
import PageTitle from "@/shared/ui/PageTitle";
import { ERROR_BANNER_CLASS, INPUT_CLASS } from "@/shared/ui/formStyles";

const PAGE_SIZE = 20;

/**
 * Account management console (Super Admin): lists every registered account from `/users`.
 * Which changes are allowed (own role, last active Super Admin, delete) is decided by the server;
 * its message is shown as it is. "Add Account" appoints Transport Office / Super Admin accounts only.
 */
export default function UsersPage() {
  const { currentUser } = useAuth();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const { users, meta, isLoading, error, create, update, remove } = useUsers({
    page,
    pageSize: PAGE_SIZE,
    sort: "createdAt:asc",
    ...(search.trim() ? { q: search.trim() } : {}),
  });

  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<ApiUser | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const totalPages = meta ? Math.max(1, Math.ceil(meta.total / meta.pageSize)) : 1;

  // Only a hint for showing the button; the server refuses anything else.
  const canDelete = (user: ApiUser) => user.role === "SuperAdmin" && user.id !== currentUser?.id;

  async function handleDelete(user: ApiUser) {
    const confirmed = window.confirm(
      `Delete ${user.fullName ?? user.email}'s account? This cannot be undone.`,
    );
    if (!confirmed) return;
    setActionError(null);
    try {
      await remove(user.id);
    } catch (caught) {
      setActionError(errorMessage(caught));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle
          title="Registered Accounts"
          subtitle="Every registered account — edit name, email, mobile, role, or active status. Delete is only available for other Super Admin accounts."
        />

        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className={buttonClass("primary")}
        >
          Add Transport Office Account
        </button>
      </div>

      <input
        type="search"
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
          setPage(1);
        }}
        placeholder="Search by name or email"
        className={`${INPUT_CLASS} max-w-sm`}
      />

      {error ? <p className={ERROR_BANNER_CLASS}>{errorMessage(error)}</p> : null}
      {actionError ? <p className={ERROR_BANNER_CLASS}>{actionError}</p> : null}

      {isLoading ? (
        <p className="text-sm text-text-muted">Loading accounts…</p>
      ) : (
        <UsersTable
          users={users}
          currentUserId={currentUser?.id}
          canDelete={canDelete}
          onEdit={setEditing}
          onDelete={handleDelete}
        />
      )}

      {meta ? (
        <div className="flex items-center justify-between text-sm text-text-muted">
          <span>
            Page {meta.page} of {totalPages} · {meta.total} accounts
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

      {editing && (
        <Modal title={`Edit ${editing.fullName ?? editing.email}`} onClose={() => setEditing(null)}>
          <EditAccountForm
            user={editing}
            onSubmit={async (patch) => {
              await update(editing.id, patch);
              setEditing(null);
            }}
            onCancel={() => setEditing(null)}
          />
        </Modal>
      )}

      {showCreate && (
        <Modal title="Add Transport Office Account" onClose={() => setShowCreate(false)}>
          <CreateAccountForm
            onSubmit={async (input) => {
              await create(input);
              setShowCreate(false);
            }}
            onCancel={() => setShowCreate(false)}
          />
        </Modal>
      )}
    </div>
  );
}
