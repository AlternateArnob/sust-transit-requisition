import type { ApplicantProfile } from "../config/constants.js";

// University directory rules (SUST Directory Requirements v3 §6, §17). Pure: no database, no clock.

/** The one email domain each profile may use. Exact match: no sub-domains, no exceptions. */
export const PROFILE_EMAIL_DOMAINS: Readonly<Record<ApplicantProfile, string>> = {
  Student: "student.sust.edu",
  Teacher: "sust.edu",
  Officer: "sust.edu",
};

/** How a profile is named on screen and in messages. The stored value stays `Officer`. */
export const profileLabel = (profile: ApplicantProfile): string =>
  profile === "Officer" ? "Staff/Officer" : profile;

export interface PersonRulesInput {
  email: string;
  fullName: string;
  profile: ApplicantProfile;
  departmentId?: number | null | undefined;
  officeId?: number | null | undefined;
  designationId?: number | null | undefined;
  registrationNumber?: string | null | undefined;
}

export interface RuleError {
  path: string;
  message: string;
}

/** Trimmed and lower-cased, like the stored column. */
export const normaliseEmail = (email: string): string => email.trim().toLowerCase();

export const requiredEmailDomain = (profile: ApplicantProfile): string =>
  PROFILE_EMAIL_DOMAINS[profile];

/** True when `email` is `local@<the profile's domain>` exactly (one `@`, a local part, same domain). */
export function emailMatchesProfile(email: string, profile: ApplicantProfile): boolean {
  const parts = normaliseEmail(email).split("@");
  if (parts.length !== 2) return false;
  const [local = "", domain = ""] = parts;
  return local.length > 0 && !/\s/.test(local) && domain === requiredEmailDomain(profile);
}

const present = (value: unknown): boolean =>
  value !== undefined && value !== null && !(typeof value === "string" && value.trim() === "");

/**
 * What a directory record must and must not carry for its profile:
 *  - Student: department and registration number; no office, no designation.
 *  - Teacher: department and designation; no office, no registration number.
 *  - Staff/Officer (stored as `Officer`): office and designation; no department, no registration number.
 */
export function validatePersonInput(input: PersonRulesInput): RuleError[] {
  const errors: RuleError[] = [];
  const add = (path: string, message: string) => errors.push({ path, message });

  if (!present(input.fullName)) add("fullName", "Full name is required.");

  if (!emailMatchesProfile(input.email, input.profile)) {
    add(
      "email",
      `A ${profileLabel(input.profile)} email must end with @${requiredEmailDomain(input.profile)}.`,
    );
  }

  const { profile } = input;
  const needsDepartment = profile === "Student" || profile === "Teacher";
  if (needsDepartment && !present(input.departmentId))
    add("departmentId", "Department is required.");
  if (!needsDepartment && present(input.departmentId)) {
    add("departmentId", "A Staff/Officer belongs to an office, not a department.");
  }
  if (profile === "Officer" && !present(input.officeId)) add("officeId", "Office is required.");
  if (profile !== "Officer" && present(input.officeId)) {
    add("officeId", `A ${profile.toLowerCase()} belongs to a department, not an office.`);
  }
  if (profile === "Student") {
    if (present(input.designationId)) add("designationId", "A student has no designation.");
    if (!present(input.registrationNumber)) {
      add("registrationNumber", "Registration number is required for a student.");
    }
  } else {
    if (!present(input.designationId)) add("designationId", "Designation is required.");
    if (present(input.registrationNumber)) {
      add("registrationNumber", "Only a student has a registration number.");
    }
  }
  return errors;
}
