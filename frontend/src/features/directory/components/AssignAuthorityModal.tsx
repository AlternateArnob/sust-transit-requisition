import { useQuery } from "@tanstack/react-query";
import { Pencil, Search, ShieldCheck } from "lucide-react";
import { useState } from "react";

import { useUnitOptions } from "@/features/directory/hooks/useDirectoryAdmin";
import {
  authorityLabel,
  authorityTypeOf,
  isOutsideOwnUnit,
} from "@/features/directory/utils/authorityForm";
import { errorMessage } from "@/shared/api/client";
import {
  type AssignAuthorityInput,
  type DirectoryPerson,
  listPeople,
  needsScopeConfirmation,
} from "@/shared/api/directoryAdmin";
import Button from "@/shared/ui/Button";
import ErrorBanner from "@/shared/ui/ErrorBanner";
import Input from "@/shared/ui/Input";
import Modal from "@/shared/ui/Modal";
import Select from "@/shared/ui/Select";
import { profileLabel } from "@/shared/utils/profileLabel";

/**
 * Gives a person approval authority over a department (Department Head) or an office (Office
 * Head); the type follows the unit. A unit that is not the person's own is a warning, not a block:
 * the server refuses it until the Super Admin confirms, and the form asks before sending that.
 */
export default function AssignAuthorityModal({
  onAssign,
  onClose,
}: {
  /** Assigns for real; rejects with the server's error. */
  onAssign: (input: AssignAuthorityInput) => Promise<unknown>;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [person, setPerson] = useState<DirectoryPerson | null>(null);
  const [unitId, setUnitId] = useState("");
  const [confirmScope, setConfirmScope] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const departments = useUnitOptions("Department");
  const offices = useUnitOptions("Office");
  const unit = [...departments, ...offices].find((item) => String(item.id) === unitId);

  const matches = useQuery({
    queryKey: ["directory-admin", "people", "authority-picker", search.trim()],
    queryFn: () => listPeople({ q: search.trim(), isActive: true, pageSize: 6 }),
    enabled: search.trim().length >= 2 && !person,
  });

  const outside = person && unit ? isOutsideOwnUnit(person, unit.id) : false;

  async function submit(confirmed: boolean) {
    if (!person || !unit) {
      setError("Choose a person and a department or office.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onAssign({
        personId: person.id,
        unitId: unit.id,
        ...(confirmed ? { confirmScope: true } : {}),
      });
    } catch (caught) {
      if (needsScopeConfirmation(caught)) setConfirmScope(true);
      else setError(errorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <Modal title="Assign approval authority" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit(confirmScope || outside);
        }}
        className="space-y-4"
      >
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium text-text">Person</span>
          {person ? (
            <div className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
              <span>
                <strong>{person.fullName}</strong> · {person.email}
              </span>
              <Button
                icon={Pencil}
                variant="secondary"
                size="sm"
                onClick={() => {
                  setPerson(null);
                  setConfirmScope(false);
                }}
              >
                Change
              </Button>
            </div>
          ) : (
            <>
              <Input
                icon={Search}
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by name or email"
                aria-label="Search people"
              />
              {matches.data?.data.length ? (
                <ul className="divide-y divide-border rounded-md border border-border">
                  {matches.data.data.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => setPerson(item)}
                        className="w-full px-3 py-2 text-left text-sm hover:bg-surface"
                      >
                        <span className="font-medium text-text">{item.fullName}</span>
                        <span className="block text-xs text-text-muted">
                          {item.email} · {profileLabel(item.profile)}
                          {item.hasAccount ? "" : " · no account yet"}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : search.trim().length >= 2 && !matches.isLoading ? (
                <p className="text-xs text-text-muted">No active person found.</p>
              ) : null}
            </>
          )}
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-text">Department or office</span>
          <Select
            value={unitId}
            onChange={(event) => {
              setUnitId(event.target.value);
              setConfirmScope(false);
            }}
          >
            <option value="">Choose…</option>
            <optgroup label="Departments">
              {departments.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Offices">
              {offices.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </optgroup>
          </Select>
        </label>

        {unit ? (
          <p className="text-sm text-text-muted">
            This makes {person ? person.fullName : "the person"} the{" "}
            <strong>{authorityLabel(authorityTypeOf(unit.kind))}</strong> of {unit.name}: they can
            recommend its requisitions.
          </p>
        ) : null}

        {confirmScope || outside ? (
          <p className="rounded-md border border-warning-bg bg-warning-bg px-3 py-2 text-sm text-warning">
            {unit?.name ?? "This unit"} is not {person?.fullName ?? "the person"}&rsquo;s own
            department or office. Assign it only if that is intended.
          </p>
        ) : null}

        <ErrorBanner>{error}</ErrorBanner>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={ShieldCheck} type="submit" disabled={busy}>
            {busy ? "Assigning…" : confirmScope || outside ? "Assign anyway" : "Assign"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
