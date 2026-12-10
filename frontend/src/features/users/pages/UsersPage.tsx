import { ChevronLeft, ChevronRight, Search, UserPlus } from "lucide-react";
import { useState } from "react";

import useAuth from "@/features/auth/hooks/useAuth";
import CreateAccountForm from "@/features/users/components/CreateAccountForm";
import DeactivateAccountModal from "@/features/users/components/DeactivateAccountModal";
import DeleteAccountModal from "@/features/users/components/DeleteAccountModal";
import EditAccountForm from "@/features/users/components/EditAccountForm";
import UsersTable from "@/features/users/components/UsersTable";
import useUsers from "@/features/users/hooks/useUsers";
import { deleteNotice } from "@/features/users/utils/accountActions";
import { errorMessage } from "@/shared/api/client";
import type { ApiUser } from "@/shared/api/types";
import Button from "@/shared/ui/Button";
import ErrorBanner from "@/shared/ui/ErrorBanner";
import Input from "@/shared/ui/Input";
import Modal from "@/shared/ui/Modal";
import PageTitle from "@/shared/ui/PageTitle";

const PAGE_SIZE = 20;

/**
 * Account management console (Super Admin): lists every registered account from `/users`.
 * Which changes are allowed (own account, last active Super Admin) is decided by the server; its
 * message is shown as it is. Deactivating shows first what it ends, and a delete needs the
 * account's email typed. "Add Account" appoints Transport Office / Super Admin accounts only.
 */
export default function UsersPage() {
  const { currentUser } = useAuth();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const { users, meta, isLoading, error, create, update, activate, deactivate, remove } = useUsers({
    page,
    pageSize: PAGE_SIZE,
    sort: "createdAt:asc",
    ...(search.trim() ? { q: search.trim() } : {}),
  });

  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<ApiUser | null>(null);
  const [deactivating, setDeactivating] = useState<ApiUser | null>(null);
  const [deleting, setDeleting] = useState<ApiUser | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const totalPages = meta ? Math.max(1, Math.ceil(meta.total / meta.pageSize)) : 1;

  const nameOf = (user: ApiUser) => user.fullName ?? user.email;

  async function handleActivate(user: ApiUser) {
    setActionError(null);
    setNotice(null);
    try {
      await activate(user.id);
      setNotice(
        `${nameOf(user)}'s account is active again. An account that registered itself confirms its email with a code at the next sign-in.`,
      );
    } catch (caught) {
      setActionError(errorMessage(caught));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle
          title="Registered Accounts"
          subtitle="Every registered account — edit name, email, mobile or role, switch it on or off, or delete it. A Department Head is made on the Authorities page, not here."
        />

        <Button icon={UserPlus} onClick={() => setShowCreate(true)}>
          Add Transport Office Account
        </Button>
      </div>

      <Input
        icon={Search}
        className="max-w-sm"
        type="search"
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
          setPage(1);
        }}
        placeholder="Search by name or email"
      />

      <ErrorBanner error={error} />
      <ErrorBanner>{actionError}</ErrorBanner>
      {notice ? (
        <p className="rounded-md border border-success-bg bg-success-bg px-3 py-2 text-sm text-success">
          {notice}
        </p>
      ) : null}

      {isLoading ? (
        <p className="text-sm text-text-muted">Loading accounts…</p>
      ) : (
        <UsersTable
          users={users}
          currentUserId={currentUser?.id}
          onEdit={setEditing}
          onActivate={handleActivate}
          onDeactivate={setDeactivating}
          onDelete={setDeleting}
        />
      )}

      {meta ? (
        <div className="flex items-center justify-between text-sm text-text-muted">
          <span>
            Page {meta.page} of {totalPages} · {meta.total} accounts
          </span>
          <div className="flex gap-2">
            <Button
              icon={ChevronLeft}
              variant="secondary"
              disabled={page <= 1}
              onClick={() => setPage((current) => current - 1)}
            >
              Previous
            </Button>
            <Button
              iconEnd={ChevronRight}
              variant="secondary"
              disabled={page >= totalPages}
              onClick={() => setPage((current) => current + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}

      {editing && (
        <Modal title={`Edit ${editing.fullName ?? editing.email}`} onClose={() => setEditing(null)}>
          <EditAccountForm
            user={editing}
            onSubmit={async (patch) => {
              await update(editing.id, patch);
              setNotice(null);
              setEditing(null);
            }}
            onCancel={() => setEditing(null)}
          />
        </Modal>
      )}

      {deactivating && (
        <DeactivateAccountModal
          user={deactivating}
          onConfirm={async () => {
            await deactivate(deactivating.id);
            setNotice(`${nameOf(deactivating)}'s account was deactivated.`);
            setDeactivating(null);
          }}
          onClose={() => setDeactivating(null)}
        />
      )}

      {deleting && (
        <DeleteAccountModal
          user={deleting}
          onConfirm={async (typedEmail) => {
            const result = await remove(deleting.id, typedEmail);
            setNotice(deleteNotice(result.outcome, nameOf(deleting)));
            setDeleting(null);
          }}
          onClose={() => setDeleting(null)}
        />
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
