/**
 * The account's role. The three staff roles (Transport In-Charge, Transport Administrator, Super
 * Admin) each have their own pages; see `shared/utils/permissions.ts`. Student, Teacher and
 * Staff/Officer are not roles but `ApplicantProfile`s of an "Applicant" account.
 */
export type UserRole =
  "Applicant" | "DepartmentHead" | "TransportInCharge" | "TransportAdministrator" | "SuperAdmin";

export type ApplicantProfile = "Teacher" | "Student" | "Officer";

export const APPLICANT_PROFILES: ApplicantProfile[] = ["Teacher", "Student", "Officer"];

export interface UserAccount {
  id: string;
  email: string;
  role: UserRole;

  applicantProfile?: ApplicantProfile;
  fullName?: string;
  mobile?: string;
  /** `/api/v1/files/:id`; the file needs the bearer token (`useFileUrl`). */
  signatureUrl?: string;
  studentRegNumber?: string;
  department?: string;
  office?: string;
  designation?: string;
  /** Optional scope used by recommender workflows to map a DepartmentHead
   *  to a specific department. Departments without a head will have no
   *  matching scope. */
  headOfDepartment?: string;
  /** Optional scope used by recommender workflows to map a DepartmentHead
   *  to a specific office. */
  headOfOffice?: string;
  /** `true` when the identity fields above come from the university records (read-only). */
  identityFromDirectory?: true;
  isVerified: boolean;
  /**
   * `false` when a Super Admin has deactivated the account: it cannot sign in at all. Different
   * from `isVerified` ("finished the email code"), which only sends the user back to that step.
   */
  isActive?: boolean;
  createdAt: string;
}

/** What the server says the signed-in user must do next (`GET /auth/me`). */
export type OnboardingStep = "otp" | "profile-setup";

/**
 * The signed-in user as the API describes them: a `UserAccount` plus what only the server knows.
 * `signatureUrl` is served by `/files/:id` and needs the bearer token (23.2 loads it as a blob).
 */
export interface SessionUser extends UserAccount {
  hasSignature: boolean;
  nextStep?: OnboardingStep;
}

export const LOCKED_PROFILE_FIELDS_BY_ROLE: Record<UserRole, ReadonlyArray<keyof UserAccount>> = {
  Applicant: ["department", "office", "designation", "studentRegNumber"],
  DepartmentHead: ["department", "office"],
  TransportInCharge: [],
  TransportAdministrator: [],
  SuperAdmin: [],
};
