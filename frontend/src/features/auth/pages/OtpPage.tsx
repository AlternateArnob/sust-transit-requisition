import { useEffect, useState } from "react";
import AuthShell, { AuthError, DevCodeNote } from "@/features/auth/components/AuthShell";
import Button from "@/shared/ui/Button";
import { FIELD_LABEL } from "@/features/requisitions/components/application/formTheme";
import { Link, Navigate, useNavigate } from "react-router-dom";
import useAuth from "@/features/auth/hooks/useAuth";
import OtpInput from "@/features/auth/components/OtpInput";
import * as authApi from "@/shared/api/auth";
import { errorMessage } from "@/shared/api/client";
import type { OtpDispatch } from "@/shared/api/types";
import { OTP_LENGTH } from "@/types";

const secondsUntil = (iso: string, now: number): number =>
  Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 1000));

const clock = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export default function OtpPage() {
  const { pendingOtp, currentUser } = useAuth();
  // The code is only known in memory. After a reload there is nothing to verify: start again.
  // Right after a successful verification `pendingOtp` is cleared and the user is signed in for
  // onboarding; they are on their way to the profile page, not back to the start.
  if (!pendingOtp) return <Navigate to={currentUser ? "/profile-setup" : "/register"} replace />;
  return <OtpForm pending={pendingOtp} />;
}

function OtpForm({ pending }: { pending: OtpDispatch }) {
  const navigate = useNavigate();
  const { setPendingOtp, startOnboarding } = useAuth();

  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const secondsLeft = secondsUntil(pending.otpExpiresAt, now);
  const resendIn = secondsUntil(pending.resendAvailableAt, now);
  const expired = secondsLeft === 0;

  async function handleVerify(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setInvalid(false);

    if (code.length !== OTP_LENGTH) {
      setError(`Please enter all ${OTP_LENGTH} digits.`);
      setInvalid(true);
      return;
    }

    setSubmitting(true);
    try {
      const session = await authApi.verifyOtp(pending.email, code);
      await startOnboarding(session.onboardingToken);
      navigate("/profile-setup");
    } catch (caught) {
      // Wrong code, expired code, too many attempts: the server's message says which.
      setError(errorMessage(caught));
      setInvalid(true);
      setCode("");
      setSubmitting(false);
    }
  }

  async function handleResend() {
    if (resendIn > 0) return;
    setError(null);
    setInvalid(false);
    try {
      setPendingOtp(await authApi.resendOtp(pending.email));
      setCode("");
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  return (
    <AuthShell
      showLogout
      title="Verify your email"
      subtitle={
        <>
          We sent a {OTP_LENGTH}-digit code to{" "}
          <span className="font-medium text-form-ink">{pending.email}</span>.
        </>
      }
    >
      {pending.devCode && !import.meta.env.PROD ? (
        <div className="mb-4">
          <DevCodeNote label="Latest code:" code={pending.devCode} />
        </div>
      ) : null}

      <form onSubmit={handleVerify} className="flex flex-col gap-4">
        <div className="flex flex-col items-center">
          <span className={FIELD_LABEL}>Verification code</span>
          <OtpInput
            length={OTP_LENGTH}
            value={code}
            onChange={setCode}
            invalid={invalid}
            disabled={submitting}
          />
          <span className="mt-2 text-xs text-form-muted">
            {expired ? "Code expired. Request a new one." : `Expires in ${clock(secondsLeft)}`}
          </span>
        </div>

        {error ? <AuthError>{error}</AuthError> : null}

        <Button type="submit" disabled={submitting || expired} className="w-full">
          {submitting ? "Verifying…" : "Verify →"}
        </Button>

        <div className="flex items-center justify-between text-sm">
          <button
            type="button"
            onClick={handleResend}
            disabled={resendIn > 0}
            className="font-medium text-primary hover:underline disabled:cursor-not-allowed disabled:text-form-muted disabled:no-underline"
          >
            {resendIn > 0 ? `Resend code in ${clock(resendIn)}` : "Resend code"}
          </button>
          <Link to="/register" className="font-medium text-form-muted hover:underline">
            Change email
          </Link>
        </div>
      </form>
    </AuthShell>
  );
}
