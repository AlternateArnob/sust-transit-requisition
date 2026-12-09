import { useState } from "react";
import AuthShell, { AuthError } from "@/features/auth/components/AuthShell";
import Button from "@/shared/ui/Button";
import { FIELD_BOXED, FIELD_LABEL } from "@/features/requisitions/components/application/formTheme";
import { useNavigate, useLocation, Link } from "react-router-dom";
import useAuth from "@/features/auth/hooks/useAuth";
import { errorMessage } from "@/shared/api/client";
import { isAdminRole } from "@/shared/utils/permissions";

interface LocationState {
  message?: string;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();

  const routedMessage = (location.state as LocationState | null)?.message;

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
        navigate("/otp");
        return;
      }
      if (outcome.kind === "onboarding") {
        navigate("/profile-setup");
        return;
      }
      const { role } = outcome.user;
      navigate(isAdminRole(role) || role === "DepartmentHead" ? "/admin" : "/dashboard");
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
          <Link to="/register" className="font-medium text-primary hover:underline">
            Register
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <label className="flex flex-col">
          <span className={FIELD_LABEL}>
            Email <span className="text-form-seal">*</span>
          </span>
          <input
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@sust.edu"
            className={FIELD_BOXED}
          />
        </label>

        <label className="flex flex-col">
          <span className={FIELD_LABEL}>
            Password <span className="text-form-seal">*</span>
          </span>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="••••••••"
            className={FIELD_BOXED}
          />
        </label>

        {error ? <AuthError>{error}</AuthError> : null}

        <Button type="submit" disabled={submitting} className="w-full">
          {submitting ? "Signing in…" : "Continue →"}
        </Button>
      </form>
    </AuthShell>
  );
}
