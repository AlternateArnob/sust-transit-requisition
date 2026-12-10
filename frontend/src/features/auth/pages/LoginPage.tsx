import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { PATHS } from "@/app/paths";
import AuthShell, { AuthError } from "@/features/auth/components/AuthShell";
import useAuth from "@/features/auth/hooks/useAuth";
import { errorMessage } from "@/shared/api/client";
import Button from "@/shared/ui/Button";
import { FORM_LABEL_CLASS } from "@/shared/ui/formStyles";
import Input from "@/shared/ui/Input";
import { homePathFor } from "@/shared/utils/permissions";

interface LocationState {
  message?: string;
  /** The page `RequireAuth` sent the user away from; they go back there after signing in. */
  from?: string;
}

/** Only same-site paths ("/my-requisitions?open=5"), never "//evil.example" or a full URL. */
function safeReturnPath(from: string | undefined): string | null {
  return from && from.startsWith("/") && !from.startsWith("//") ? from : null;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();

  const locationState = location.state as LocationState | null;
  const routedMessage = locationState?.message;
  const returnPath = safeReturnPath(locationState?.from);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(routedMessage ?? null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (!password) {
      setError("Please enter your password.");
      return;
    }

    setSubmitting(true);
    try {
      // The server decides everything: wrong password, deactivated account, lock-out (its message is
      // shown as is) and whether the account must first verify its email.
      const outcome = await login(email.trim().toLowerCase(), password);

      if (outcome.kind === "otp-required") {
        navigate(PATHS.otp);
        return;
      }
      if (outcome.kind === "onboarding") {
        navigate(PATHS.profileSetup);
        return;
      }
      navigate(returnPath ?? homePathFor(outcome.user.role), { replace: true });
    } catch (caught) {
      setError(errorMessage(caught));
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Log in"
      subtitle="Enter the email and password for your account."
      footer={
        <>
          Need an account?{" "}
          <Link to={PATHS.register} className="font-medium text-primary hover:underline">
            Register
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

        <label className="flex flex-col">
          <span className={FORM_LABEL_CLASS}>
            Password <span className="text-form-seal">*</span>
          </span>
          <Input
            variant="form"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="••••••••"
          />
        </label>

        {error ? <AuthError>{error}</AuthError> : null}

        <Button iconEnd={ArrowRight} type="submit" disabled={submitting} className="w-full">
          {submitting ? "Signing in…" : "Continue"}
        </Button>
      </form>
    </AuthShell>
  );
}
