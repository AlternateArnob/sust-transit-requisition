// Response shapes of the auth endpoints (backend/docs/openapi.yaml). Empty profile fields are
// left out by the server, never sent as null.

export type ApiRole =
  "Applicant" | "DepartmentHead" | "TransportInCharge" | "TransportAdministrator" | "SuperAdmin";

/** `PublicUser`: the account as the API describes it. */
export interface ApiUser {
  id: string;
  email: string;
  role: ApiRole;
  applicantProfile?: "Teacher" | "Student" | "Officer";
  fullName?: string;
  mobile?: string;
  studentRegNumber?: string;
  department?: string;
  office?: string;
  designation?: string;
  headOfDepartment?: string;
  headOfOffice?: string;
  /**
   * `true` when name, type, department, office, designation and registration number come from
   * the university records: show them read-only. Left out for accounts without a directory link.
   */
  identityFromDirectory?: true;
  hasSignature: boolean;
  /** `/api/v1/files/:id`; the file needs the bearer token. */
  signatureUrl?: string;
  isVerified: boolean;
  isActive: boolean;
  createdAt: string;
}

/** `GET /auth/me`: the user, plus `nextStep` while onboarding is not finished. */
export interface MeResponse extends ApiUser {
  nextStep?: "otp" | "profile-setup";
}

/** A code was emailed. The code itself is never part of the response. */
export interface OtpDispatch {
  email: string;
  otpExpiresAt: string;
  resendAvailableAt: string;
}

export interface LoginSession {
  accessToken: string;
  expiresIn: number;
  user: ApiUser;
}

export interface OnboardingSession {
  onboardingToken: string;
  user: ApiUser;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown; requestId?: string };
}
