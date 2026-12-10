import { UserPlus } from "lucide-react";
import { useState } from "react";

import { MIN_PASSWORD_LENGTH } from "@/features/auth/utils/passwordRules";
import { errorMessage, fieldErrors } from "@/shared/api/client";
import type { CreateUserInput } from "@/shared/api/users";
import Button from "@/shared/ui/Button";
import ErrorBanner from "@/shared/ui/ErrorBanner";
import Input from "@/shared/ui/Input";
import Select from "@/shared/ui/Select";
import { ADMIN_ROLES, type AdminRole } from "@/shared/utils/permissions";

export default function CreateAccountForm({
  onSubmit,
  onCancel,
}: {
  /** Rejects with the server's error (duplicate email, weak password, ...). */
  onSubmit: (input: CreateUserInput) => Promise<unknown>;
  onCancel: () => void;
}) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AdminRole>("TransportInCharge");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedName || !trimmedEmail) {
      setError("Name and email are required.");
      return;
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }

    setBusy(true);
    try {
      await onSubmit({ fullName: trimmedName, email: trimmedEmail, role, password });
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
        <Input type="text" value={fullName} onChange={(event) => setFullName(event.target.value)} />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium text-text">Email</span>
        <Input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="name@sust.edu"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium text-text">Role</span>
        <Select value={role} onChange={(event) => setRole(event.target.value as AdminRole)}>
          {ADMIN_ROLES.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </Select>
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium text-text">Initial Password</span>
        <Input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
        />
      </label>

      <ErrorBanner>{error}</ErrorBanner>

      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>

        <Button icon={UserPlus} type="submit" disabled={busy}>
          {busy ? "Creating…" : "Create Account"}
        </Button>
      </div>
    </form>
  );
}
