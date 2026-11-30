import { useState } from "react";
import useAuth from "@/features/auth/hooks/useAuth";
import { MIN_PASSWORD_LENGTH } from "@/features/auth/utils/passwordRules";
import { changePassword } from "@/shared/api/profile";
import { errorMessage, fieldErrors } from "@/shared/api/client";
import { buttonClass } from "@/shared/ui/buttonStyles";
import { ERROR_BANNER_CLASS, INPUT_CLASS } from "@/shared/ui/formStyles";

/**
 * `PUT /me/password`. The server signs every other device out when the password changes, so the
 * browser signs in again with the new password to get a fresh session cookie.
 */
export default function ChangePasswordForm() {
  const { currentUser, login } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!currentUser) return;
    setSaved(false);
    setBanner(null);

    const local: Record<string, string> = {};
    if (!current) local.currentPassword = "Enter your current password.";
    if (next.length < MIN_PASSWORD_LENGTH) {
      local.newPassword = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
    }
    if (next !== confirm) local.confirm = "Passwords do not match.";
    setErrors(local);
    if (Object.keys(local).length > 0) return;

    setBusy(true);
    try {
      await changePassword(current, next);
      setCurrent("");
      setNext("");
      setConfirm("");
      setSaved(true);
      await login(currentUser.email, next).catch(() => undefined);
    } catch (error) {
      const fields = fieldErrors(error);
      setErrors(fields);
      if (Object.keys(fields).length === 0) setBanner(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const field = (label: string, value: string, set: (v: string) => void, key: string) => (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium text-text">{label}</span>
      <input
        type="password"
        autoComplete={key === "currentPassword" ? "current-password" : "new-password"}
        value={value}
        onChange={(event) => set(event.target.value)}
        className={INPUT_CLASS}
      />
      {errors[key] ? <span className="text-xs text-error">{errors[key]}</span> : null}
    </label>
  );

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-lg border border-border bg-white p-6 shadow-sm"
    >
      <h2 className="text-base font-semibold text-text">Change password</h2>
      {field("Current password", current, setCurrent, "currentPassword")}
      {field("New password", next, setNext, "newPassword")}
      {field("Confirm new password", confirm, setConfirm, "confirm")}

      {banner ? <p className={ERROR_BANNER_CLASS}>{banner}</p> : null}
      {saved ? (
        <p className="rounded-md border border-success-bg bg-success-bg px-3 py-2 text-sm text-success">
          Password changed.
        </p>
      ) : null}

      <div className="flex justify-end">
        <button type="submit" disabled={busy} className={buttonClass("primary")}>
          {busy ? "Saving…" : "Change password"}
        </button>
      </div>
    </form>
  );
}
