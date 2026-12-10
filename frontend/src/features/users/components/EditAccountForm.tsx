import { useState } from "react";

import {
  buildUserPatch,
  SETTABLE_ROLES,
  type SettableRole,
} from "@/features/users/utils/userPatch";
import { errorMessage, fieldErrors } from "@/shared/api/client";
import type { ApiUser } from "@/shared/api/types";
import type { UpdateUserInput } from "@/shared/api/users";
import Button from "@/shared/ui/Button";
import ErrorBanner from "@/shared/ui/ErrorBanner";
import Input from "@/shared/ui/Input";
import Select from "@/shared/ui/Select";
import { isDepartmentHead } from "@/shared/utils/permissions";
import { roleLabel } from "@/shared/utils/roleLabel";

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

  const isHead = isDepartmentHead(user.role);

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
        <Input
          className="read-only:bg-neutral-bg read-only:text-text-muted"
          type="text"
          value={fullName}
          readOnly={user.identityFromDirectory === true}
          onChange={(event) => setFullName(event.target.value)}
        />
        {user.identityFromDirectory ? (
          <span className="text-xs text-text-muted">This comes from the university records.</span>
        ) : null}
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium text-text">Email</span>
        <Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium text-text">Mobile Number</span>
        <Input
          type="tel"
          value={mobile}
          onChange={(event) => setMobile(event.target.value)}
          placeholder="01XXXXXXXXX"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium text-text">Role</span>
        <Select
          className="disabled:cursor-not-allowed disabled:bg-neutral-bg disabled:text-form-placeholder"
          value={role}
          disabled={isHead}
          onChange={(event) => setRole(event.target.value as SettableRole)}
        >
          {isHead ? <option value="DepartmentHead">{roleLabel("DepartmentHead")}</option> : null}
          {SETTABLE_ROLES.map((item) => (
            <option key={item} value={item}>
              {roleLabel(item)}
            </option>
          ))}
        </Select>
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

      <ErrorBanner>{error}</ErrorBanner>

      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>

        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save Changes"}
        </Button>
      </div>
    </form>
  );
}
