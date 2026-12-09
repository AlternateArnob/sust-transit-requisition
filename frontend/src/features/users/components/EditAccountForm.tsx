import { useState } from "react";

import { buttonClass } from "@/shared/ui/buttonStyles";
import { errorMessage, fieldErrors } from "@/shared/api/client";
import type { ApiUser } from "@/shared/api/types";
import type { UpdateUserInput } from "@/shared/api/users";
import {
  buildUserPatch,
  SETTABLE_ROLES,
  type SettableRole,
} from "@/features/users/utils/userPatch";
import { roleLabel } from "@/shared/utils/roleLabel";
import { ERROR_BANNER_CLASS, INPUT_CLASS, SELECT_CLASS } from "@/shared/ui/formStyles";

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
  const [fullName, setFullName] = useState(user.fullName ?? "");
  const [email, setEmail] = useState(user.email);
  const [mobile, setMobile] = useState(user.mobile ?? "");
  const [role, setRole] = useState<SettableRole | "DepartmentHead">(
    user.role === "DepartmentHead" ? "DepartmentHead" : user.role,
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isHead = user.role === "DepartmentHead";

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!fullName.trim() || !email.trim()) {
      setError("Name and email are required.");
      return;
    }
    const patch = buildUserPatch(user, { fullName, email, mobile, role });
    if (Object.keys(patch).length === 0) {
      onCancel();
      return;
    }

    setBusy(true);
    try {
      await onSubmit(patch);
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
          readOnly={user.identityFromDirectory === true}
          onChange={(event) => setFullName(event.target.value)}
          className={`${INPUT_CLASS} read-only:bg-neutral-bg read-only:text-text-muted`}
        />
        {user.identityFromDirectory ? (
          <span className="text-xs text-text-muted">This comes from the university records.</span>
        ) : null}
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
          disabled={isHead}
          onChange={(event) => setRole(event.target.value as SettableRole)}
          className={`${SELECT_CLASS} disabled:cursor-not-allowed disabled:bg-neutral-bg disabled:text-form-placeholder`}
        >
          {isHead ? <option value="DepartmentHead">{roleLabel("DepartmentHead")}</option> : null}
          {SETTABLE_ROLES.map((item) => (
            <option key={item} value={item}>
              {roleLabel(item)}
            </option>
          ))}
        </select>
        {isHead ? (
          <span className="text-xs text-text-muted">
            This role follows the person's approval authorities, so it can't be changed here.
          </span>
        ) : (
          <span className="text-xs text-text-muted">
            A Department Head is made by giving a person an approval authority, not here.
          </span>
        )}
      </label>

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
