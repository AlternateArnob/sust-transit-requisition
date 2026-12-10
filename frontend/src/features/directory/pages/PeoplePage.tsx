import { useQuery } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  FileUp,
  KeyRound,
  Pencil,
  Search,
  UserCheck,
  UserPlus,
  UserX,
} from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";

import { PATHS } from "@/app/paths";
import CreatePersonAccountModal from "@/features/directory/components/CreatePersonAccountModal";
import DeactivatePersonModal from "@/features/directory/components/DeactivatePersonModal";
import PersonFormModal from "@/features/directory/components/PersonFormModal";
import ResetAccountModal from "@/features/directory/components/ResetAccountModal";
import { useUnitOptions } from "@/features/directory/hooks/useDirectoryAdmin";
import usePeople from "@/features/directory/hooks/usePeople";
import {
  buildCreatePersonInput,
  buildPersonPatch,
  PROFILES,
  unitOf,
} from "@/features/directory/utils/personForm";
import { errorMessage } from "@/shared/api/client";
import { type DirectoryPerson, getPerson } from "@/shared/api/directoryAdmin";
import Button from "@/shared/ui/Button";
import ButtonLink from "@/shared/ui/ButtonLink";
import ErrorBanner from "@/shared/ui/ErrorBanner";
import { EMPTY_STATE_CLASS, TABLE_CARD_CLASS, TABLE_HEAD_CLASS } from "@/shared/ui/formStyles";
import Input from "@/shared/ui/Input";
import PageTitle from "@/shared/ui/PageTitle";
import Select from "@/shared/ui/Select";
import { profileLabel } from "@/shared/utils/profileLabel";
import type { ApplicantProfile } from "@/types/user";

const PAGE_SIZE = 20;

type StatusFilter = "all" | "active" | "inactive";

/**
 * The university's people (Super Admin): everyone who may register. Add and edit a record, take a
 * person out or back in, hand a mailbox to a new holder, or create an account for someone who
 * cannot receive an email code. The server decides what is allowed and its message is shown as is.
 */
export default function PeoplePage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [profile, setProfile] = useState<"" | ApplicantProfile>("");
  const [unitId, setUnitId] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");

  const departments = useUnitOptions("Department");
  const offices = useUnitOptions("Office");

  const {
    people,
    meta,
    isLoading,
    error,
    create,
    update,
    deactivate,
    reactivate,
    resetAccount,
    createAccount,
  } = usePeople({
    page,
    pageSize: PAGE_SIZE,
    ...(search.trim() ? { q: search.trim() } : {}),
    ...(profile ? { profile } : {}),
    ...(unitId ? { unitId: Number(unitId) } : {}),
    ...(status === "all" ? {} : { isActive: status === "active" }),
  });

  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<DirectoryPerson | null>(null);
  const [deactivating, setDeactivating] = useState<DirectoryPerson | null>(null);
  const [resetting, setResetting] = useState<DirectoryPerson | null>(null);
  const [creatingAccount, setCreatingAccount] = useState<DirectoryPerson | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // `?edit=<id>` opens that person's edit form: the link a refused delete gives for each person.
  const [searchParams, setSearchParams] = useSearchParams();
  const editId = searchParams.get("edit");
  const linked = useQuery({
    queryKey: ["directory-admin", "person", editId],
    queryFn: () => getPerson(editId!),
    enabled: editId !== null,
    staleTime: 0,
    retry: false,
  });
  const editTarget = editing ?? (editId !== null ? (linked.data ?? null) : null);
  const closeEdit = () => {
    setEditing(null);
    if (editId !== null) setSearchParams({}, { replace: true });
  };

  const totalPages = meta ? Math.max(1, Math.ceil(meta.total / meta.pageSize)) : 1;

  /** A filter changed: go back to the first page. */
  const filtered =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      setPage(1);
    };

  async function handleReactivate(person: DirectoryPerson) {
    setActionError(null);
    setNotice(null);
    try {
      await reactivate(person.id);
      setNotice(
        person.hasAccount
          ? `${person.fullName} is active again. An account that registered itself confirms its email with a code at the next sign-in.`
          : `${person.fullName} is active again.`,
      );
    } catch (caught) {
      setActionError(errorMessage(caught));
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle
        title="People"
        subtitle="Everyone in the university records who may register: students, teachers and staff. An account can only be made for someone listed here."
        actions={
          <div className="flex flex-wrap gap-2">
            <ButtonLink to={PATHS.importPeople} variant="secondary" icon={FileUp}>
              Import CSV
            </ButtonLink>
            <Button icon={UserPlus} onClick={() => setAdding(true)}>
              Add person
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap gap-3">
        <Input
          icon={Search}
          className="w-full max-w-sm"
          type="search"
          value={search}
          onChange={(event) => filtered(setSearch)(event.target.value)}
          placeholder="Search by name or email"
        />
        <Select
          className="w-auto"
          value={profile}
          onChange={(event) => filtered(setProfile)(event.target.value as "" | ApplicantProfile)}
          aria-label="Type"
        >
          <option value="">All types</option>
          {PROFILES.map((item) => (
            <option key={item} value={item}>
              {profileLabel(item)}
            </option>
          ))}
        </Select>
        <Select
          className="w-auto"
          value={unitId}
          onChange={(event) => filtered(setUnitId)(event.target.value)}
          aria-label="Department or office"
        >
          <option value="">All departments and offices</option>
          <optgroup label="Departments">
            {departments.map((unit) => (
              <option key={unit.id} value={unit.id}>
                {unit.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Offices">
            {offices.map((unit) => (
              <option key={unit.id} value={unit.id}>
                {unit.name}
              </option>
            ))}
          </optgroup>
        </Select>
        <Select
          className="w-auto"
          value={status}
          onChange={(event) => filtered(setStatus)(event.target.value as StatusFilter)}
          aria-label="Status"
        >
          <option value="all">All</option>
          <option value="active">Active</option>
          <option value="inactive">Deactivated</option>
        </Select>
      </div>

      <ErrorBanner error={error} />
      <ErrorBanner>{actionError}</ErrorBanner>
      {editId !== null && linked.error ? <ErrorBanner error={linked.error} /> : null}
      {notice ? (
        <p className="rounded-md border border-success-bg bg-success-bg px-3 py-2 text-sm text-success">
          {notice}
        </p>
      ) : null}

      {isLoading ? (
        <p className="text-sm text-text-muted">Loading…</p>
      ) : people.length === 0 ? (
        <p className={EMPTY_STATE_CLASS}>No person found.</p>
      ) : (
        <div className={TABLE_CARD_CLASS}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className={TABLE_HEAD_CLASS}>
                <tr>
                  <th className="px-4 py-3 font-semibold">Name</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 font-semibold">Department / Office</th>
                  <th className="px-4 py-3 font-semibold">Designation</th>
                  <th className="px-4 py-3 font-semibold">Account</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {people.map((person, index) => (
                  <tr
                    key={person.id}
                    className={`border-t border-border ${index % 2 === 1 ? "bg-surface" : "bg-white"}`}
                  >
                    <td className="px-4 py-3">
                      <div className="font-medium text-text">{person.fullName}</div>
                      <div className="text-xs text-text-muted">{person.email}</div>
                    </td>
                    <td className="px-4 py-3 text-text-muted">{profileLabel(person.profile)}</td>
                    <td className="px-4 py-3 text-text-muted">{unitOf(person)}</td>
                    <td className="px-4 py-3 text-text-muted">{person.designation?.name ?? "—"}</td>
                    <td className="px-4 py-3 text-text-muted">
                      {person.hasAccount ? "Has an account" : "No account"}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                          person.isActive ? "bg-success-bg text-success" : "bg-error-bg text-error"
                        }`}
                      >
                        {person.isActive ? "Active" : "Deactivated"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          icon={Pencil}
                          variant="secondary"
                          size="sm"
                          onClick={() => setEditing(person)}
                        >
                          Edit
                        </Button>
                        {person.isActive && !person.hasAccount ? (
                          <Button
                            icon={UserPlus}
                            variant="secondary"
                            size="sm"
                            onClick={() => setCreatingAccount(person)}
                          >
                            Create account
                          </Button>
                        ) : null}
                        {person.isActive && person.hasAccount ? (
                          <Button
                            icon={KeyRound}
                            variant="secondary"
                            size="sm"
                            onClick={() => setResetting(person)}
                          >
                            Reset account
                          </Button>
                        ) : null}
                        {person.isActive ? (
                          <Button
                            icon={UserX}
                            variant="danger"
                            size="sm"
                            onClick={() => setDeactivating(person)}
                          >
                            Deactivate
                          </Button>
                        ) : (
                          <Button
                            icon={UserCheck}
                            variant="secondary"
                            size="sm"
                            onClick={() => handleReactivate(person)}
                          >
                            Reactivate
                          </Button>
                        )}
                      </div>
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
            Page {meta.page} of {totalPages} · {meta.total} people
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

      {adding ? (
        <PersonFormModal
          onSubmit={async (values) => {
            await create(buildCreatePersonInput(values));
            setNotice(`${values.fullName.trim()} was added.`);
            setAdding(false);
          }}
          onClose={() => setAdding(false)}
        />
      ) : null}

      {editTarget ? (
        <PersonFormModal
          person={editTarget}
          onSubmit={async (values) => {
            const patch = buildPersonPatch(editTarget, values);
            if (Object.keys(patch).length > 0) {
              await update(editTarget.id, patch);
              setNotice(`${patch.fullName ?? editTarget.fullName} was updated.`);
            }
            closeEdit();
          }}
          onClose={closeEdit}
        />
      ) : null}

      {deactivating ? (
        <DeactivatePersonModal
          person={deactivating}
          onConfirm={async () => {
            await deactivate(deactivating.id);
            setNotice(`${deactivating.fullName} was deactivated.`);
            setDeactivating(null);
          }}
          onClose={() => setDeactivating(null)}
        />
      ) : null}

      {resetting ? (
        <ResetAccountModal
          person={resetting}
          onConfirm={async (input) => {
            const result = await resetAccount(resetting.id, input);
            setNotice(
              result.accountReset
                ? `The account of ${resetting.email} was reset. ${input.fullName} sets it up again with a code sent to that email.`
                : `${input.fullName} is now recorded for ${resetting.email}.`,
            );
            setResetting(null);
          }}
          onClose={() => setResetting(null)}
        />
      ) : null}

      {creatingAccount ? (
        <CreatePersonAccountModal
          person={creatingAccount}
          onConfirm={async (password) => {
            await createAccount(creatingAccount.id, password);
            setNotice(
              `An account was created for ${creatingAccount.fullName}. They sign in with the password you typed and choose their own.`,
            );
            setCreatingAccount(null);
          }}
          onClose={() => setCreatingAccount(null)}
        />
      ) : null}
    </div>
  );
}
