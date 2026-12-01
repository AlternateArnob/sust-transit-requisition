import { useState } from "react";
import { Link } from "react-router-dom";

import useAuth from "@/features/auth/hooks/useAuth";
import ChangePasswordForm from "@/features/users/components/ChangePasswordForm";
import { errorMessage, fieldErrors } from "@/shared/api/client";
import { saveProfile } from "@/shared/api/profile";
import { buttonClass } from "@/shared/ui/buttonStyles";
import PageTitle from "@/shared/ui/PageTitle";
import { ERROR_BANNER_CLASS, INPUT_CLASS } from "@/shared/ui/formStyles";
import { roleLabel } from "@/shared/utils/roleLabel";

/**
 * Self-service profile editing for Transport Office and Super Admin accounts: name and mobile.
 * The email is the login and cannot be changed here.
 */
export default function ProfilePage() {
  const { currentUser, reloadUser } = useAuth();

  const [fullName, setFullName] = useState(currentUser?.fullName ?? "");
  const [mobile, setMobile] = useState(currentUser?.mobile ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!currentUser) {
    return null;
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setErrors({});
    setSaved(false);

    const local: Record<string, string> = {};
    if (!fullName.trim()) local.fullName = "Full name is required.";
    if (!mobile.trim()) local.mobile = "Mobile number is required.";
    if (Object.keys(local).length > 0) {
      setErrors(local);
      return;
    }

    setBusy(true);
    try {
      await saveProfile({ fullName: fullName.trim(), mobile: mobile.trim() });
      await reloadUser();
      setSaved(true);
    } catch (caught) {
      const fields = fieldErrors(caught);
      setErrors(fields);
      if (Object.keys(fields).length === 0) setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <PageTitle
        title="Edit Profile"
        subtitle={<>{roleLabel(currentUser.role)} — update your own account details.</>}
      />

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-lg border border-border bg-white p-6 shadow-sm"
      >
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-text">Full Name</span>
          <input
            type="text"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            className={INPUT_CLASS}
          />
          {errors.fullName ? <span className="text-xs text-error">{errors.fullName}</span> : null}
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-text">Email</span>
          <input type="email" value={currentUser.email} readOnly disabled className={INPUT_CLASS} />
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
          {errors.mobile ? <span className="text-xs text-error">{errors.mobile}</span> : null}
        </label>

        {error && <p className={ERROR_BANNER_CLASS}>{error}</p>}

        {saved && !error && (
          <p className="rounded-md border border-success-bg bg-success-bg px-3 py-2 text-sm text-success">
            Profile updated.
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Link to="/admin" className={`${buttonClass("secondary")} flex`}>
            Back to Dashboard
          </Link>

          <button type="submit" disabled={busy} className={buttonClass("primary")}>
            {busy ? "Saving…" : "Save Changes"}
          </button>
        </div>
      </form>

      <ChangePasswordForm />
    </div>
  );
}
