import { Pencil, Plus, Power, Search, Trash2 } from "lucide-react";
import { useState } from "react";

import ConfirmDeleteModal from "@/features/directory/components/ConfirmDeleteModal";
import DeleteBlockedNotice from "@/features/directory/components/DeleteBlockedNotice";
import InUseNotice from "@/features/directory/components/InUseNotice";
import UnitFormModal from "@/features/directory/components/UnitFormModal";
import { useUnits } from "@/features/directory/hooks/useDirectoryAdmin";
import { buildUnitPatch } from "@/features/directory/utils/directoryForms";
import { ApiError, errorMessage } from "@/shared/api/client";
import {
  type DirectoryUnit,
  type InUseDetails,
  inUseDetails,
  type UnitKind,
} from "@/shared/api/directoryAdmin";
import Button from "@/shared/ui/Button";
import ErrorBanner from "@/shared/ui/ErrorBanner";
import { EMPTY_STATE_CLASS, TABLE_CARD_CLASS, TABLE_HEAD_CLASS } from "@/shared/ui/formStyles";
import Input from "@/shared/ui/Input";
import PageTitle from "@/shared/ui/PageTitle";
import Select from "@/shared/ui/Select";

const TEXT: Record<UnitKind, { title: string; subtitle: string; one: string }> = {
  Department: {
    title: "Departments",
    subtitle:
      "The university's departments. People and requisitions are filed under these names; an approval authority on a department makes someone its head.",
    one: "department",
  },
  Office: {
    title: "Offices",
    subtitle:
      "The university's offices. Staff and Officers are filed under these names; an approval authority on an office makes someone its head.",
    one: "office",
  },
};

type StatusFilter = "all" | "active" | "inactive";

/**
 * Departments or offices (Super Admin). Add, rename, give a short code, switch on or off. The
 * server decides what is allowed: a unit still used by active people or authorities cannot be
 * switched off, and the page shows who uses it.
 */
export default function DirectoryUnitsPage({ kind }: { kind: UnitKind }) {
  const text = TEXT[kind];
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const { units, isLoading, error, create, update, remove } = useUnits(kind, {
    ...(search.trim() ? { q: search.trim() } : {}),
    ...(status === "all" ? {} : { isActive: status === "active" }),
  });

  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<DirectoryUnit | null>(null);
  const [blocked, setBlocked] = useState<{ name: string; details: InUseDetails } | null>(null);
  const [deleting, setDeleting] = useState<DirectoryUnit | null>(null);
  const [deleteBlocked, setDeleteBlocked] = useState<{
    message: string;
    details: InUseDetails;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleDelete(unit: DirectoryUnit) {
    setBlocked(null);
    setDeleteBlocked(null);
    setActionError(null);
    setNotice(null);
    try {
      await remove(unit.id);
      setNotice(`${unit.name} was deleted.`);
      setDeleting(null);
    } catch (caught) {
      const usage = inUseDetails(caught);
      if (usage && caught instanceof ApiError) {
        // Who still uses it is shown on the page, with a way to move them.
        setDeleteBlocked({ message: caught.message, details: usage });
        setDeleting(null);
        return;
      }
      throw caught;
    }
  }

  async function setActive(unit: DirectoryUnit, isActive: boolean) {
    setBlocked(null);
    setDeleteBlocked(null);
    setActionError(null);
    setNotice(null);
    try {
      await update(unit.id, { isActive });
      setNotice(`${unit.name} is ${isActive ? "active again" : "switched off"}.`);
    } catch (caught) {
      const usage = inUseDetails(caught);
      if (usage) setBlocked({ name: unit.name, details: usage });
      else setActionError(errorMessage(caught));
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle
        title={text.title}
        subtitle={text.subtitle}
        actions={
          <Button icon={Plus} onClick={() => setAdding(true)}>
            Add {text.one}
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
      ) : units.length === 0 ? (
        <p className={EMPTY_STATE_CLASS}>No {text.one} found.</p>
      ) : (
        <div className={TABLE_CARD_CLASS}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className={TABLE_HEAD_CLASS}>
                <tr>
                  <th className="px-4 py-3 font-semibold">Name</th>
                  <th className="px-4 py-3 font-semibold">Short code</th>
                  {kind === "Department" ? (
                    <th className="px-4 py-3 font-semibold">School</th>
                  ) : null}
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {units.map((unit, index) => (
                  <tr
                    key={unit.id}
                    className={`border-t border-border ${index % 2 === 1 ? "bg-surface" : "bg-white"}`}
                  >
                    <td className="px-4 py-3 font-medium text-text">{unit.name}</td>
                    <td className="px-4 py-3 text-text-muted">{unit.shortCode ?? "—"}</td>
                    {kind === "Department" ? (
                      <td className="px-4 py-3 text-text-muted">{unit.school ?? "—"}</td>
                    ) : null}
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                          unit.isActive ? "bg-success-bg text-success" : "bg-error-bg text-error"
                        }`}
                      >
                        {unit.isActive ? "Active" : "Switched off"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-2">
                        <Button
                          icon={Pencil}
                          variant="secondary"
                          size="sm"
                          onClick={() => setEditing(unit)}
                        >
                          Edit
                        </Button>
                        <Button
                          icon={Power}
                          size="sm"
                          variant={unit.isActive ? "danger" : "secondary"}
                          onClick={() => setActive(unit, !unit.isActive)}
                        >
                          {unit.isActive ? "Switch off" : "Switch on"}
                        </Button>
                        <Button
                          icon={Trash2}
                          variant="danger"
                          size="sm"
                          onClick={() => setDeleting(unit)}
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
        <UnitFormModal
          kind={kind}
          onSubmit={async (values) => {
            await create({
              kind,
              name: values.name.trim(),
              ...(values.shortCode.trim() ? { shortCode: values.shortCode.trim() } : {}),
              ...(kind === "Department" && values.school.trim()
                ? { school: values.school.trim() }
                : {}),
            });
            setNotice(`${values.name.trim()} was added.`);
            setAdding(false);
          }}
          onClose={() => setAdding(false)}
        />
      ) : null}

      {deleting ? (
        <ConfirmDeleteModal
          name={deleting.name}
          kind={kind === "Department" ? "department" : "office"}
          onConfirm={() => handleDelete(deleting)}
          onClose={() => setDeleting(null)}
        />
      ) : null}

      {editing ? (
        <UnitFormModal
          kind={kind}
          unit={editing}
          onSubmit={async (values) => {
            const patch = buildUnitPatch(editing, values);
            if (Object.keys(patch).length > 0) {
              await update(editing.id, patch);
              setNotice(`${patch.name ?? editing.name} was updated.`);
            }
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}
