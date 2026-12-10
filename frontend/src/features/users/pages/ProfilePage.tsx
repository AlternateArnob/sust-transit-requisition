import { ArrowLeft } from "lucide-react";
import { useState } from "react";

import { PATHS } from "@/app/paths";
import useAuth from "@/features/auth/hooks/useAuth";
import ChangePasswordForm from "@/features/users/components/ChangePasswordForm";
import { errorMessage, fieldErrors } from "@/shared/api/client";
import { saveProfile } from "@/shared/api/profile";
import Button from "@/shared/ui/Button";
import ButtonLink from "@/shared/ui/ButtonLink";
import ErrorBanner from "@/shared/ui/ErrorBanner";
import Input from "@/shared/ui/Input";
import PageTitle from "@/shared/ui/PageTitle";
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
          <Input
            type="text"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
          />
          {errors.fullName ? <span className="text-xs text-error">{errors.fullName}</span> : null}
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-text">Email</span>
          <Input type="email" value={currentUser.email} readOnly disabled />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-text">Mobile Number</span>
          <Input
            type="tel"
            value={mobile}
            onChange={(event) => setMobile(event.target.value)}
            placeholder="01XXXXXXXXX"
          />
          {errors.mobile ? <span className="text-xs text-error">{errors.mobile}</span> : null}
        </label>

        <ErrorBanner>{error}</ErrorBanner>

        {saved && !error && (
          <p className="rounded-md border border-success-bg bg-success-bg px-3 py-2 text-sm text-success">
            Profile updated.
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <ButtonLink to={PATHS.admin} variant="secondary" icon={ArrowLeft}>
            Back to Dashboard
          </ButtonLink>

          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save Changes"}
          </Button>
        </div>
      </form>

      <ChangePasswordForm />
    </div>
  );
}
