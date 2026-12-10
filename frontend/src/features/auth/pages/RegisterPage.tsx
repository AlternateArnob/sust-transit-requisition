import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { PATHS } from "@/app/paths";
import AuthShell, { AuthError } from "@/features/auth/components/AuthShell";
import useAuth from "@/features/auth/hooks/useAuth";
import { isSustEmail } from "@/features/auth/utils/authUtils";
import * as authApi from "@/shared/api/auth";
import { ApiError, errorMessage } from "@/shared/api/client";
import Button from "@/shared/ui/Button";
import { FORM_LABEL_CLASS } from "@/shared/ui/formStyles";
import Input from "@/shared/ui/Input";

/** Shown when the email is not in the university records (the server sends the same words). */
export const NOT_IN_DIRECTORY_MESSAGE =
  "Your email is not in the university records. Contact the Transport Office.";

export default function RegisterPage() {
  const navigate = useNavigate();
  const { pendingOtp, setPendingOtp } = useAuth();

  const [email, setEmail] = useState(pendingOtp?.email ?? "");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const trimmed = email.trim().toLowerCase();
    if (!isSustEmail(trimmed)) {
      setError("Please use a valid @sust.edu or @student.sust.edu email address.");
      return;
    }

    setSubmitting(true);
    try {
      setPendingOtp(await authApi.register(trimmed));
      navigate(PATHS.otp);
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.code === "EMAIL_NOT_IN_DIRECTORY"
          ? NOT_IN_DIRECTORY_MESSAGE
          : errorMessage(caught),
      );
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Create account"
      subtitle="Use your SUST email. We will send a one-time code to verify it."
      footer={
        <>
          Already have an account?{" "}
          <Link to={PATHS.login} className="font-medium text-primary hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <label className="flex flex-col">
          <span className={FORM_LABEL_CLASS}>
            Email <span className="text-form-seal">*</span>
          </span>
          <Input
            variant="form"
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@sust.edu"
          />
        </label>

        {error ? <AuthError>{error}</AuthError> : null}

        <Button iconEnd={ArrowRight} type="submit" disabled={submitting} className="w-full">
          {submitting ? "Sending code…" : "Send verification code"}
        </Button>
      </form>
    </AuthShell>
  );
}
