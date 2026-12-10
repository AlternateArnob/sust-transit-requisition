import { isDepartmentHead } from "@/shared/utils/permissions";
import type { ApplicantProfile, RequisitionType, UserRole } from "@/types";

/**
 * Acceptable email domains for SUST accounts. Centralised so the rule is
 * easy to update if a new domain is added (e.g. faculty.sust.edu).
 */
export const SUST_EMAIL_DOMAINS: ReadonlyArray<string> = ["sust.edu", "student.sust.edu"];

export function isSustEmail(email: string): boolean {
  const trimmed = email.trim().toLowerCase();
  if (!trimmed.includes("@")) {
    return false;
  }
  const [, domain = ""] = trimmed.split("@");
  return SUST_EMAIL_DOMAINS.some((allowed) => domain === allowed || domain.endsWith(`.${allowed}`));
}

/**
 * Per spec §5: a Department/Office Head recommendation is only required
 * for official use by Students, Teachers, and Officers. Personal and
 * Departmental use never go through a recommender.
 *
 * A Department Head applying for their own department's vehicle is the
 * recommender, so there is nobody above them to recommend: their
 * application goes straight to Transport In Charge. Pass the applicant's
 * `role` so that case is detected.
 */
export function requiresRecommendation(
  profile: ApplicantProfile | undefined,
  requisitionType: RequisitionType,
  role?: UserRole,
): boolean {
  if (isDepartmentHead(role)) {
    return false;
  }
  if (requisitionType !== "Departmental/Official") {
    return false;
  }
  return profile === "Student" || profile === "Teacher" || profile === "Officer";
}
