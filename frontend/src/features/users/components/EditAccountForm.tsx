import { useState } from "react";

import { useDirectory } from "@/shared/api/directory";
import { buttonClass } from "@/shared/ui/buttonStyles";
import { errorMessage, fieldErrors } from "@/shared/api/client";
import type { ApiRole, ApiUser } from "@/shared/api/types";
import type { UpdateUserInput } from "@/shared/api/users";
import { roleLabel } from "@/shared/utils/roleLabel";
import { ERROR_BANNER_CLASS, INPUT_CLASS, SELECT_CLASS } from "@/shared/ui/formStyles";

const ALL_ROLES: ApiRole[] = [
  "Applicant",
  "DepartmentHead",
  "TransportInCharge",
  "TransportAdministrator",
  "SuperAdmin",
];

export default function EditAccountForm({
  user,
  onSubmit,
  onCancel,
}: {
  user: ApiUser;
  /** Rejects with the server's error (own role, last Super Admin, duplicate email, ...). */
  onSubmit: (patch: UpdateUserInput) => Promise<unknown>;
  onCancel: () => void;
}) {
  const { departments, offices } = useDirectory();
  const [fullName, setFullName] = useState(user.fullName ?? "");
  const [email, setEmail] = useState(user.email);
  const [mobile, setMobile] = useState(user.mobile ?? "");
  const [role, setRole] = useState<ApiRole>(user.role);
  const [isActive, setIsActive] = useState(user.isActive);
  const [headOfDepartment, setHeadOfDepartment] = useState(user.headOfDepartment ?? "");
  const [headOfOffice, setHeadOfOffice] = useState(user.headOfOffice ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedMobile = mobile.trim();

    if (!trimmedName || !trimmedEmail) {
      setError("Name and email are required.");
      return;
    }

    setBusy(true);
    try {
      await onSubmit({
        fullName: trimmedName,
        email: trimmedEmail,
        mobile: trimmedMobile,
        role,
        isActive,
        headOfDepartment: headOfDepartment || null,
        headOfOffice: headOfOffice || null,
      });
    } catch (caught) {
      const fields = fieldErrors(caught);
      setError(Object.values(fields)[0] ?? errorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium text-text">Full Name</span>
        <input
          type="text"
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
          className={INPUT_CLASS}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium text-text">Email</span>
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className={INPUT_CLASS}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium text-text">Mobile Number</span>
        <input
          type="tel"
          value={mobile}
          onChange={(event) => setMobile(event.target.value)}
          placeholder="01XXXXXXXXX"
          className={INPUT_CLASS}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium text-text">Role</span>
        <select
          value={role}
          onChange={(event) => setRole(event.target.value as ApiRole)}
          className="h-10 rounded-md border border-border bg-white px-3 text-sm text-text outline-none focus:border-primary focus:ring-2 focus:ring-primary disabled:cursor-not-allowed disabled:bg-neutral-bg disabled:text-form-placeholder"
        >
          {ALL_ROLES.map((item) => (
            <option key={item} value={item}>
              {roleLabel(item)}
            </option>
          ))}
        </select>
      </label>

      {role === "DepartmentHead" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium text-text">Head of Department</span>
            <select
              value={headOfDepartment}
              onChange={(event) => setHeadOfDepartment(event.target.value)}
              className={SELECT_CLASS}
            >
              <option value="">— none —</option>
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium text-text">Head of Office</span>
            <select
              value={headOfOffice}
              onChange={(event) => setHeadOfOffice(event.target.value)}
              className={SELECT_CLASS}
            >
              <option value="">— none —</option>
              {offices.map((off) => (
                <option key={off} value={off}>
                  {off}
                </option>
              ))}
            </select>
          </label>

          <p className="text-xs text-text-muted sm:col-span-2">
            Set one of these to determine which requisitions route to this person for recommendation
            — a requisition's Department or Office must match exactly for it to reach them.
          </p>
        </div>
      ) : null}

      <div className="flex items-center justify-between rounded-md border border-border px-3 py-2">
        <span className="text-sm font-medium text-text">Account Active</span>
        <button
          type="button"
          onClick={() => setIsActive((current) => !current)}
          className={`h-8 rounded-md border px-3 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
            isActive
              ? "border-border text-success hover:bg-success-bg/40"
              : "border-border text-error hover:bg-error-bg/50"
          }`}
        >
          {isActive ? "Active" : "Deactivated"}
        </button>
      </div>

      {error && <p className={ERROR_BANNER_CLASS}>{error}</p>}

      <div className="flex justify-end gap-2 pt-2">
        <button type="button" onClick={onCancel} className={buttonClass("secondary")}>
          Cancel
        </button>

        <button type="submit" disabled={busy} className={buttonClass("primary")}>
          {busy ? "Saving…" : "Save Changes"}
        </button>
      </div>
    </form>
  );
}
