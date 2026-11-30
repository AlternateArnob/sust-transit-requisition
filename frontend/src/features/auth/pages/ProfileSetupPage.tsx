import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import useAuth from "@/features/auth/hooks/useAuth";
import ProfileField from "@/features/auth/components/ProfileField";
import SignatureUpload from "@/features/auth/components/SignatureUpload";
import SustLogo from "@/shared/ui/SustLogo";
import { SECTION_TITLE } from "@/features/requisitions/components/application/formTheme";
import ApplicantHeader from "@/app/layout/ApplicantHeader";
import { APPLICANT_PROFILES } from "@/types";
import type { ApplicantProfile, UserAccount } from "@/types";
import { requiresProfileFields } from "@/features/auth/utils/authUtils";
import { MIN_PASSWORD_LENGTH } from "@/features/auth/utils/passwordRules";
import ChangePasswordForm from "@/features/users/components/ChangePasswordForm";
import { useDirectory } from "@/shared/api/directory";
import { saveProfile, uploadSignature } from "@/shared/api/profile";
import useFileUrl from "@/shared/api/useFileUrl";
import { errorMessage, fieldErrors, getTokenKind } from "@/shared/api/client";

interface ProfileFormErrors {
  fullName?: string;
  mobile?: string;
  department?: string;
  office?: string;
  designation?: string;
  studentRegNumber?: string;
  signature?: string;
  applicantProfile?: string;
  password?: string;
  confirmPassword?: string;
}

export default function ProfileSetupPage() {
  const navigate = useNavigate();
  const { currentUser, isAuthenticated, login, reloadUser } = useAuth();
  const { departments, offices } = useDirectory();

  const [fullName, setFullName] = useState(currentUser?.fullName ?? "");
  const [mobile, setMobile] = useState(currentUser?.mobile ?? "");
  const [applicantProfile, setApplicantProfile] = useState<ApplicantProfile | "">(
    currentUser?.applicantProfile ?? "",
  );
  const [department, setDepartment] = useState(currentUser?.department ?? "");
  const [office, setOffice] = useState(currentUser?.office ?? "");
  const [designation, setDesignation] = useState(currentUser?.designation ?? "");
  const [studentRegNumber, setStudentRegNumber] = useState(currentUser?.studentRegNumber ?? "");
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
      navigate("/login");
      return;
    }
    // Applicants and Department/Office Heads (who also apply for
    // vehicles) use this page; Transport Office roles have /admin/profile.
    if (currentUser.role !== "Applicant" && currentUser.role !== "DepartmentHead") {
      navigate("/admin");
      return;
    }
  }, [isAuthenticated, currentUser, navigate]);

  const requiredFields = useMemo(
    () => (applicantProfile ? requiresProfileFields(applicantProfile) : []),
    [applicantProfile],
  );

  // Locking is temporarily disabled: for now the applicant should be able
  // to change department/designation/office/studentRegNumber at any time,
  // including after verification. The lock infrastructure below
  // (isLocked/requiredFields, and the `disabled={lockActive && ...}` wiring
  // on each field) is left in place, just dormant, so it can be
  // re-enabled later by restoring `Boolean(currentUser?.isVerified)` here
  // without having to rebuild it.
  const lockActive = false;

  function isLocked(field: keyof UserAccount): boolean {
    if (!lockActive) return false;
    return requiredFields.includes(field);
  }

  function validate(): ProfileFormErrors {
    const next: ProfileFormErrors = {};

    if (!fullName.trim()) next.fullName = "Full name is required.";
    if (!mobile.trim()) next.mobile = "Mobile number is required.";
    if (!signatureFile && !currentUser?.hasSignature) next.signature = "Signature is required.";

    if (applicantProfile === "Student") {
      if (!department.trim()) next.department = "Department is required.";
      if (!studentRegNumber.trim()) next.studentRegNumber = "Registration number is required.";
    }
    if (applicantProfile === "Teacher") {
      if (!department.trim()) next.department = "Department is required.";
      if (!designation.trim()) next.designation = "Designation is required.";
    }
    if (applicantProfile === "Officer") {
      if (!office.trim()) next.office = "Office is required.";
      if (!designation.trim()) next.designation = "Designation is required.";
    }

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
      await saveProfile({
        ...(applicantProfile ? { applicantProfile } : {}),
        fullName: fullName.trim(),
        mobile: mobile.trim(),
        department: department.trim(),
        office: office.trim(),
        designation: designation.trim(),
        studentRegNumber: studentRegNumber.trim(),
        ...(hasExistingPassword ? {} : { password }),
      });

      if (getTokenKind() === "onboarding") {
        // The onboarding token cannot be refreshed: sign in with the new password for a full session.
        await login(currentUser.email, password);
      } else {
        await reloadUser();
      }
      // Same landing decision as LoginPage.tsx.
      navigate(currentUser.role === "DepartmentHead" ? "/admin" : "/dashboard");
    } catch (error) {
      const fields = fieldErrors(error);
      if (Object.keys(fields).length > 0) {
        setErrors({
          ...fields,
          ...(fields.file ? { signature: fields.file } : {}),
        });
      } else {
        setFormError(errorMessage(error));
      }
      setSubmitting(false);
    }
  }

  if (!currentUser) return null;

  const inputClass = (hasError?: boolean) =>
    `h-10 rounded-md border bg-form-field px-3 text-sm text-form-ink outline-none placeholder:text-form-placeholder focus:border-primary focus:bg-white focus:ring-1 focus:ring-primary disabled:bg-form-band disabled:text-form-muted disabled:cursor-not-allowed ${
      hasError ? "border-form-seal" : "border-form-rule"
    }`;

  const isHead = currentUser.role === "DepartmentHead";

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
            Update your details below at any time — this information is shown on your requisitions.
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-8">
            <ProfileSection title="Applicant Type">
              <div className="flex flex-col gap-4">
                <ProfileField label="Applicant profile" required error={errors.applicantProfile}>
                  <select
                    value={applicantProfile}
                    onChange={(event) =>
                      setApplicantProfile(event.target.value as ApplicantProfile)
                    }
                    className={inputClass()}
                  >
                    <option value="">Select…</option>
                    {APPLICANT_PROFILES.map((profile) => (
                      <option key={profile} value={profile}>
                        {profile}
                      </option>
                    ))}
                  </select>
                </ProfileField>
              </div>
            </ProfileSection>

            <ProfileSection title="Personal and Affiliation Details">
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <ProfileField label="Full name" required error={errors.fullName}>
                    <input
                      value={fullName}
                      onChange={(event) => setFullName(event.target.value)}
                      className={inputClass(!!errors.fullName)}
                    />
                  </ProfileField>

                  <ProfileField label="Mobile" required error={errors.mobile}>
                    <input
                      type="tel"
                      value={mobile}
                      onChange={(event) => setMobile(event.target.value)}
                      className={inputClass(!!errors.mobile)}
                    />
                  </ProfileField>
                </div>

                {applicantProfile === "Student" ? (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <ProfileField
                      label="Department"
                      required
                      locked={isLocked("department")}
                      error={errors.department}
                    >
                      <select
                        value={department}
                        onChange={(event) => setDepartment(event.target.value)}
                        disabled={lockActive && isLocked("department")}
                        className={inputClass(!!errors.department)}
                      >
                        <option value="">Select department…</option>
                        {departments.map((dept) => (
                          <option key={dept} value={dept}>
                            {dept}
                          </option>
                        ))}
                      </select>
                    </ProfileField>
                    <ProfileField
                      label="Student registration number"
                      required
                      locked={isLocked("studentRegNumber")}
                      error={errors.studentRegNumber}
                    >
                      <input
                        value={studentRegNumber}
                        onChange={(event) => setStudentRegNumber(event.target.value)}
                        disabled={lockActive && isLocked("studentRegNumber")}
                        className={inputClass(!!errors.studentRegNumber)}
                      />
                    </ProfileField>
                  </div>
                ) : null}

                {applicantProfile === "Teacher" ? (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <ProfileField
                      label="Department"
                      required
                      locked={isLocked("department")}
                      error={errors.department}
                    >
                      <select
                        value={department}
                        onChange={(event) => setDepartment(event.target.value)}
                        disabled={lockActive && isLocked("department")}
                        className={inputClass(!!errors.department)}
                      >
                        <option value="">Select department…</option>
                        {departments.map((dept) => (
                          <option key={dept} value={dept}>
                            {dept}
                          </option>
                        ))}
                      </select>
                    </ProfileField>
                    <ProfileField
                      label="Designation"
                      required
                      locked={isLocked("designation")}
                      error={errors.designation}
                    >
                      <input
                        value={designation}
                        onChange={(event) => setDesignation(event.target.value)}
                        disabled={lockActive && isLocked("designation")}
                        className={inputClass(!!errors.designation)}
                      />
                    </ProfileField>
                  </div>
                ) : null}

                {applicantProfile === "Officer" ? (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <ProfileField
                      label="Office"
                      required
                      locked={isLocked("office")}
                      error={errors.office}
                    >
                      <select
                        value={office}
                        onChange={(event) => setOffice(event.target.value)}
                        disabled={lockActive && isLocked("office")}
                        className={inputClass(!!errors.office)}
                      >
                        <option value="">Select office…</option>
                        {offices.map((off) => (
                          <option key={off} value={off}>
                            {off}
                          </option>
                        ))}
                      </select>
                    </ProfileField>
                    <ProfileField
                      label="Designation"
                      required
                      locked={isLocked("designation")}
                      error={errors.designation}
                    >
                      <input
                        value={designation}
                        onChange={(event) => setDesignation(event.target.value)}
                        disabled={lockActive && isLocked("designation")}
                        className={inputClass(!!errors.designation)}
                      />
                    </ProfileField>
                  </div>
                ) : null}
              </div>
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
              <button
                type="button"
                onClick={() => navigate(isHead ? "/admin" : "/dashboard")}
                className="h-10 rounded-md border border-form-rule bg-white px-4 text-sm font-medium text-form-muted hover:bg-form-band"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-10 rounded-md bg-form-action px-5 text-sm font-medium text-white hover:bg-secondary disabled:opacity-60"
              >
                {submitting ? "Saving…" : "Save Profile →"}
              </button>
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

/** One titled section of the profile form, matching the requisition form. */
function ProfileSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="pt-1">
      <h2 className={`${SECTION_TITLE} mb-4`}>{title}</h2>
      {children}
    </section>
  );
}
