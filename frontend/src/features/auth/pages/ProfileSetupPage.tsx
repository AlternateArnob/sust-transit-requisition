import { ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import ApplicantHeader from "@/app/layout/ApplicantHeader";
import { PATHS } from "@/app/paths";
import ProfileField from "@/features/auth/components/ProfileField";
import SignatureUpload from "@/features/auth/components/SignatureUpload";
import useAuth from "@/features/auth/hooks/useAuth";
import { MIN_PASSWORD_LENGTH } from "@/features/auth/utils/passwordRules";
import ChangePasswordForm from "@/features/users/components/ChangePasswordForm";
import { errorMessage, fieldErrors, getTokenKind } from "@/shared/api/client";
import { saveProfile, uploadSignature } from "@/shared/api/profile";
import useFileUrl from "@/shared/api/useFileUrl";
import Button from "@/shared/ui/Button";
import { FORM_SECTION_TITLE_CLASS } from "@/shared/ui/formStyles";
import SustLogo from "@/shared/ui/SustLogo";
import { homePathFor, isApplicantSide, isDepartmentHead } from "@/shared/utils/permissions";
import { profileLabel } from "@/shared/utils/profileLabel";

interface ProfileFormErrors {
  mobile?: string;
  signature?: string;
  password?: string;
  confirmPassword?: string;
}

export default function ProfileSetupPage() {
  const navigate = useNavigate();
  const { currentUser, isAuthenticated, login, reloadUser } = useAuth();

  const [mobile, setMobile] = useState(currentUser?.mobile ?? "");
  const [signatureFile, setSignatureFile] = useState<File | undefined>();
  const existingSignatureUrl = useFileUrl(currentUser?.signatureUrl);
  // The server reports `nextStep` until the password and profile are complete.
  const hasExistingPassword = currentUser !== null && currentUser.nextStep === undefined;
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<ProfileFormErrors>({});

  useEffect(() => {
    if (!isAuthenticated || !currentUser) {
      navigate(PATHS.login);
      return;
    }
    // Applicants and Department/Office Heads (who also apply for
    // vehicles) use this page; Transport Office roles have /admin/profile.
    if (!isApplicantSide(currentUser.role)) {
      navigate(PATHS.admin);
      return;
    }
  }, [isAuthenticated, currentUser, navigate]);

  function validate(): ProfileFormErrors {
    const next: ProfileFormErrors = {};

    if (!mobile.trim()) next.mobile = "Mobile number is required.";
    if (!signatureFile && !currentUser?.hasSignature) next.signature = "Signature is required.";

    // The password is chosen once, here. Changing it later asks for the current one (below).
    if (!hasExistingPassword) {
      if (!password) {
        next.password = "Password is required.";
      } else if (password.length < MIN_PASSWORD_LENGTH) {
        next.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
      }
      if (!confirmPassword) {
        next.confirmPassword = "Please confirm your password.";
      } else if (password !== confirmPassword) {
        next.confirmPassword = "Passwords do not match.";
      }
    }

    return next;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!currentUser) return;
    setFormError(null);

    const next = validate();
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    try {
      // The server only accepts the profile once a signature exists, so the image goes first.
      if (signatureFile) await uploadSignature(signatureFile);
      await saveProfile({ mobile: mobile.trim(), ...(hasExistingPassword ? {} : { password }) });

      if (getTokenKind() === "onboarding") {
        // The onboarding token cannot be refreshed: sign in with the new password for a full session.
        await login(currentUser.email, password);
      } else {
        await reloadUser();
      }
      // Same landing decision as LoginPage.tsx.
      navigate(homePathFor(currentUser.role));
    } catch (error) {
      const fields = fieldErrors(error);
      const known: ProfileFormErrors = {
        ...(fields.mobile ? { mobile: fields.mobile } : {}),
        ...(fields.password ? { password: fields.password } : {}),
        ...(fields.signature || fields.file ? { signature: fields.signature ?? fields.file } : {}),
      };
      if (Object.keys(known).length > 0) setErrors(known);
      else setFormError(errorMessage(error));
      setSubmitting(false);
    }
  }

  if (!currentUser) return null;

  const inputClass = (hasError?: boolean) =>
    `h-10 rounded-md border bg-form-field px-3 text-sm text-form-ink outline-none placeholder:text-form-placeholder focus:border-primary focus:bg-white focus:ring-1 focus:ring-primary disabled:bg-form-band disabled:text-form-muted disabled:cursor-not-allowed ${
      hasError ? "border-form-seal" : "border-form-rule"
    }`;

  const isHead = isDepartmentHead(currentUser.role);

  return (
    <div className="min-h-screen bg-surface">
      {/* Same top bar as every other applicant page */}
      <ApplicantHeader active="profile" />

      <main className="mx-auto max-w-3xl px-4 py-10">
        <div className="mx-auto rounded-lg border border-form-rule bg-white px-5 py-6 shadow-sm sm:px-10 sm:py-9">
          <header className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <SustLogo heightClass="h-14" />
              <div>
                <p className="text-xs text-form-muted">
                  Shahjalal University of Science and Technology · Transport Wing
                </p>
                <h1 className="mt-1 inline-block border-b-2 border-form-action pb-1 text-lg font-bold uppercase tracking-wide text-form-action sm:text-xl">
                  Applicant Profile
                </h1>
              </div>
            </div>

            <div className="text-right">
              <p className="text-xs text-form-muted">Account</p>
              <p className="text-sm font-bold text-form-action">{currentUser.email}</p>
            </div>
          </header>

          <p className="mt-5 text-sm text-form-muted">
            Your name and affiliation are shown on your requisitions. You only add your mobile
            number, your signature and your password.
          </p>

          {currentUser.identityFromDirectory ? null : (
            <p className="mt-6 rounded-md border border-form-seal px-3 py-2 text-sm text-form-seal">
              This account is not linked to the university records. Contact the Transport Office.
            </p>
          )}

          <form onSubmit={handleSubmit} className="mt-8 space-y-8">
            <ProfileSection title="From the University Records">
              <p className="mb-4 text-sm text-form-muted">
                These details come from the university records and cannot be changed here. If
                something is wrong, contact the Transport Office.
              </p>
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <ReadOnlyValue label="Name" value={currentUser.fullName} />
                <ReadOnlyValue
                  label="Applicant type"
                  value={
                    currentUser.applicantProfile
                      ? profileLabel(currentUser.applicantProfile)
                      : undefined
                  }
                />
                <ReadOnlyValue label="Department" value={currentUser.department} />
                <ReadOnlyValue label="Office" value={currentUser.office} />
                <ReadOnlyValue label="Designation" value={currentUser.designation} />
                <ReadOnlyValue
                  label="Student registration number"
                  value={currentUser.studentRegNumber}
                />
              </dl>
            </ProfileSection>

            <ProfileSection title="Contact">
              <ProfileField label="Mobile" required error={errors.mobile}>
                <input
                  type="tel"
                  value={mobile}
                  onChange={(event) => setMobile(event.target.value)}
                  className={inputClass(!!errors.mobile)}
                />
              </ProfileField>
            </ProfileSection>

            <ProfileSection title="Signature">
              <ProfileField
                label="Signature"
                error={errors.signature}
                helperText="PNG or JPG, ideally on a light background."
              >
                <SignatureUpload
                  file={signatureFile}
                  onChange={setSignatureFile}
                  existingUrl={existingSignatureUrl}
                />
              </ProfileField>
            </ProfileSection>

            {hasExistingPassword ? null : (
              <ProfileSection title="Account Security">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <ProfileField
                    label="Password"
                    required
                    error={errors.password}
                    helperText={`At least ${MIN_PASSWORD_LENGTH} characters. You'll use this with your email to log in.`}
                  >
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      className={inputClass(!!errors.password)}
                    />
                  </ProfileField>

                  <ProfileField label="Confirm password" required error={errors.confirmPassword}>
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      className={inputClass(!!errors.confirmPassword)}
                    />
                  </ProfileField>
                </div>
              </ProfileSection>
            )}

            {formError ? (
              <p className="rounded-md border border-form-seal px-3 py-2 text-sm text-form-seal">
                {formError}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-form-rule pt-5">
              <Button
                variant="secondary"
                onClick={() => navigate(isHead ? PATHS.admin : PATHS.dashboard)}
              >
                Cancel
              </Button>
              <Button
                iconEnd={ArrowRight}
                type="submit"
                disabled={submitting || !currentUser.identityFromDirectory}
              >
                {submitting ? "Saving…" : "Save Profile"}
              </Button>
            </div>
          </form>

          {hasExistingPassword ? (
            <div className="mt-8">
              <ChangePasswordForm />
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}

/** A value from the university records, shown as text, never as an input. */
function ReadOnlyValue({ label, value }: { label: string; value: string | undefined }) {
  if (!value) return null;
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-[13px] font-medium text-form-muted">{label}</dt>
      <dd className="min-h-10 rounded-md border border-form-rule bg-form-band px-3 py-2 text-sm text-form-ink">
        {value}
      </dd>
    </div>
  );
}

/** One titled section of the profile form, matching the requisition form. */
function ProfileSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="pt-1">
      <h2 className={`${FORM_SECTION_TITLE_CLASS} mb-4`}>{title}</h2>
      {children}
    </section>
  );
}
