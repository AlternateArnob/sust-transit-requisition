import type { ApplicantProfile, RequisitionType } from "../config/constants.js";

/** Acceptable email domains for SUST accounts (subdomains such as cse.sust.edu also count). */
export const SUST_EMAIL_DOMAINS: ReadonlyArray<string> = ["sust.edu", "student.sust.edu"];

/**
 * True for `local@sust.edu`, `local@student.sust.edu` and subdomains of those.
 * Hardened compared with the frontend port: exactly one `@` and a non-empty local part.
 */
export function isSustEmail(email: string): boolean {
  const parts = email.trim().toLowerCase().split("@");
  if (parts.length !== 2) return false;
  const [local = "", domain = ""] = parts;
  if (local.length === 0) return false;
  return SUST_EMAIL_DOMAINS.some((allowed) => domain === allowed || domain.endsWith(`.${allowed}`));
}

/**
 * Part 1 §11.3, Directory D7. A requester who holds an active authority on the unit the
 * requisition is routed to is their own recommender (`isHeadOfUnit`); a head of another unit is not.
 * Only Departmental/Official requisitions by Students, Teachers or Officers need one. Always
 * computed on the server from the stored profile and the authorities, never from a client flag.
 */
export function requiresRecommendation(
  profile: ApplicantProfile | null | undefined,
  requisitionType: RequisitionType,
  isHeadOfUnit = false,
): boolean {
  if (isHeadOfUnit) return false;
  if (requisitionType !== "Departmental/Official") return false;
  return profile === "Student" || profile === "Teacher" || profile === "Officer";
}

/**
 * Where a submitted requisition goes next (Part 1 §11.3 and §11.4).
 * A requisition that already has a recommender (it was recommended, then sent back by the
 * Transport In-Charge) is not sent to the head again.
 */
export function resolveSubmissionStatus(input: {
  profile: ApplicantProfile | null | undefined;
  requisitionType: RequisitionType;
  isHeadOfUnit?: boolean;
  hasRecommender?: boolean;
}): "Pending Recommendation" | "Pending on Transport Office" {
  if (input.hasRecommender) return "Pending on Transport Office";
  return requiresRecommendation(input.profile, input.requisitionType, input.isHeadOfUnit)
    ? "Pending Recommendation"
    : "Pending on Transport Office";
}

/** The requisition's `department` snapshot: the requester's department, or office for officers. */
export function snapshotDepartment(user: {
  department?: string | null;
  office?: string | null;
}): string | null {
  const department = (user.department ?? "").trim();
  if (department) return department;
  const office = (user.office ?? "").trim();
  return office || null;
}
