import { Pencil, Plus, Power, Search, Trash2 } from "lucide-react";
import { useState } from "react";

import ConfirmDeleteModal from "@/features/directory/components/ConfirmDeleteModal";
import DeleteBlockedNotice from "@/features/directory/components/DeleteBlockedNotice";
import DesignationFormModal from "@/features/directory/components/DesignationFormModal";
import InUseNotice from "@/features/directory/components/InUseNotice";
import { useDesignationsAdmin } from "@/features/directory/hooks/useDirectoryAdmin";
import { ApiError, errorMessage } from "@/shared/api/client";
import {
  type DirectoryDesignation,
  type InUseDetails,
  inUseDetails,
} from "@/shared/api/directoryAdmin";
import Button from "@/shared/ui/Button";
import ErrorBanner from "@/shared/ui/ErrorBanner";
import { EMPTY_STATE_CLASS, TABLE_CARD_CLASS, TABLE_HEAD_CLASS } from "@/shared/ui/formStyles";
import Input from "@/shared/ui/Input";
import PageTitle from "@/shared/ui/PageTitle";
import Select from "@/shared/ui/Select";

type StatusFilter = "all" | "active" | "inactive";

/**
 * Designations (Super Admin): the positions people hold, such as "Professor". One still given to
 * active people cannot be switched off; the page shows who has it.
 */
export default function DesignationsPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const { designations, isLoading, error, create, update, remove } = useDesignationsAdmin({
    ...(search.trim() ? { q: search.trim() } : {}),
    ...(status === "all" ? {} : { isActive: status === "active" }),
  });

  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<DirectoryDesignation | null>(null);
  const [blocked, setBlocked] = useState<{ name: string; details: InUseDetails } | null>(null);
  const [deleting, setDeleting] = useState<DirectoryDesignation | null>(null);
  const [deleteBlocked, setDeleteBlocked] = useState<{
    message: string;
    details: InUseDetails;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleDelete(item: DirectoryDesignation) {
    setBlocked(null);
    setDeleteBlocked(null);
    setActionError(null);
    setNotice(null);
    try {
      await remove(item.id);
      setNotice(`${item.name} was deleted.`);
      setDeleting(null);
    } catch (caught) {
      const usage = inUseDetails(caught);
      if (usage && caught instanceof ApiError) {
        setDeleteBlocked({ message: caught.message, details: usage });
        setDeleting(null);
        return;
      }
      throw caught;
    }
  }

  async function setActive(item: DirectoryDesignation, isActive: boolean) {
    setBlocked(null);
    setDeleteBlocked(null);
    setActionError(null);
    setNotice(null);
    try {
      await update(item.id, { isActive });
      setNotice(`${item.name} is ${isActive ? "active again" : "switched off"}.`);
    } catch (caught) {
      const usage = inUseDetails(caught);
      if (usage) setBlocked({ name: item.name, details: usage });
      else setActionError(errorMessage(caught));
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle
        title="Designations"
        subtitle="The positions people hold, such as Professor or Assistant Registrar. Teachers and Staff/Officers are filed under one."
        actions={
          <Button icon={Plus} onClick={() => setAdding(true)}>
            Add designation
          </Button>
        }
      />

      <div className="flex flex-wrap gap-3">
        <Input
          icon={Search}
          className="w-full max-w-sm"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by name"
        />
        <Select
          className="w-auto"
          value={status}
          onChange={(event) => setStatus(event.target.value as StatusFilter)}
          aria-label="Status"
        >
          <option value="all">All</option>
          <option value="active">Active</option>
          <option value="inactive">Switched off</option>
        </Select>
      </div>

      <ErrorBanner error={error} />
      <ErrorBanner>{actionError}</ErrorBanner>
      {blocked ? <InUseNotice name={blocked.name} details={blocked.details} /> : null}
      {deleteBlocked ? (
        <DeleteBlockedNotice message={deleteBlocked.message} details={deleteBlocked.details} />
      ) : null}
      {notice ? (
        <p className="rounded-md border border-success-bg bg-success-bg px-3 py-2 text-sm text-success">
          {notice}
        </p>
      ) : null}

      {isLoading ? (
        <p className="text-sm text-text-muted">Loading…</p>
      ) : designations.length === 0 ? (
        <p className={EMPTY_STATE_CLASS}>No designation found.</p>
      ) : (
        <div className={TABLE_CARD_CLASS}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className={TABLE_HEAD_CLASS}>
                <tr>
                  <th className="px-4 py-3 font-semibold">Name</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {designations.map((item, index) => (
                  <tr
                    key={item.id}
                    className={`border-t border-border ${index % 2 === 1 ? "bg-surface" : "bg-white"}`}
                  >
                    <td className="px-4 py-3 font-medium text-text">{item.name}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                          item.isActive ? "bg-success-bg text-success" : "bg-error-bg text-error"
                        }`}
                      >
                        {item.isActive ? "Active" : "Switched off"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-2">
                        <Button
                          icon={Pencil}
                          variant="secondary"
                          size="sm"
                          onClick={() => setEditing(item)}
                        >
                          Rename
                        </Button>
                        <Button
                          icon={Power}
                          size="sm"
                          variant={item.isActive ? "danger" : "secondary"}
                          onClick={() => setActive(item, !item.isActive)}
                        >
                          {item.isActive ? "Switch off" : "Switch on"}
                        </Button>
                        <Button
                          icon={Trash2}
                          variant="danger"
                          size="sm"
                          onClick={() => setDeleting(item)}
                        >
                          Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {adding ? (
        <DesignationFormModal
          onSubmit={async (name) => {
            await create(name);
            setNotice(`${name} was added.`);
            setAdding(false);
          }}
          onClose={() => setAdding(false)}
        />
      ) : null}

      {deleting ? (
        <ConfirmDeleteModal
          name={deleting.name}
          kind="designation"
          onConfirm={() => handleDelete(deleting)}
          onClose={() => setDeleting(null)}
        />
      ) : null}

      {editing ? (
        <DesignationFormModal
          designation={editing}
          onSubmit={async (name) => {
            if (name !== editing.name) {
              await update(editing.id, { name });
              setNotice(`${name} was updated.`);
            }
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}
