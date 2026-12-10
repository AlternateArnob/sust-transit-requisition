import { UserPlus } from "lucide-react";
import { useState } from "react";

import { errorMessage, fieldErrors } from "@/shared/api/client";
import type { DirectoryPerson } from "@/shared/api/directoryAdmin";
import Button from "@/shared/ui/Button";
import ErrorBanner from "@/shared/ui/ErrorBanner";
import Input from "@/shared/ui/Input";
import Modal from "@/shared/ui/Modal";

/**
 * Creates the account of a person who has none, with a first password the Super Admin types. The
 * account is verified and active at once (for someone whose mailbox cannot receive a code); the
 * person must set a password of their own at the first sign-in and then complete their profile.
 */
export default function CreatePersonAccountModal({
  person,
  onConfirm,
  onClose,
}: {
  person: DirectoryPerson;
  /** Creates for real; rejects with the server's error (for example the password policy). */
  onConfirm: (password: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!password) {
      setError("Enter the first password.");
      return;
    }
    setBusy(true);
    try {
      await onConfirm(password);
    } catch (caught) {
      setError(Object.values(fieldErrors(caught))[0] ?? errorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <Modal title={`Create an account for ${person.fullName}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm text-text">
          The account for <strong>{person.email}</strong> is ready to use at once, without an email
          code. Tell {person.fullName} this password in person: they must choose their own at the
          first sign-in.
        </p>

        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium text-text">First password</span>
          <Input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
          />
        </label>

        <ErrorBanner>{error}</ErrorBanner>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={UserPlus} type="submit" disabled={busy}>
            {busy ? "Creating…" : "Create account"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
