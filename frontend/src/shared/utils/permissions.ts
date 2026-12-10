import { PATHS } from "@/app/paths";
import type { UserRole } from "@/types";

/**
 * Who may do what, in one place. Pages and components call these helpers instead of comparing
 * `currentUser.role === "..."`, so a change to the permission matrix is made here only. The server
 * enforces every rule again; these only decide what the interface offers.
 */

/** The Transport Office roles and the Super Admin: the staff side of the /admin shell. */
export const ADMIN_ROLES = ["TransportInCharge", "TransportAdministrator", "SuperAdmin"] as const;

export type AdminRole = (typeof ADMIN_ROLES)[number];

/** Roles that use the /admin layout: the staff roles plus the Department / Office Head. */
export const ADMIN_LAYOUT_ROLES: ReadonlyArray<UserRole> = [...ADMIN_ROLES, "DepartmentHead"];

/** Roles that apply for vehicles themselves: they use /apply, /my-requisitions and /my-mileage. */
export const APPLICANT_SIDE_ROLES: ReadonlyArray<UserRole> = ["Applicant", "DepartmentHead"];

// --- Role checks ------------------------------------------------------------------------------

export function isAdminRole(role: UserRole | undefined): role is AdminRole {
  return role !== undefined && (ADMIN_ROLES as ReadonlyArray<UserRole>).includes(role);
}

export function isTransportInCharge(role: UserRole | undefined): boolean {
  return role === "TransportInCharge";
}

export function isTransportAdministrator(role: UserRole | undefined): boolean {
  return role === "TransportAdministrator";
}

export function isSuperAdmin(role: UserRole | undefined): boolean {
  return role === "SuperAdmin";
}

export function isDepartmentHead(role: UserRole | undefined): boolean {
  return role === "DepartmentHead";
}

export function isApplicant(role: UserRole | undefined): boolean {
  return role === "Applicant";
}

/** True for the roles that apply for vehicles (an Applicant, or a head applying for themselves). */
export function isApplicantSide(role: UserRole | undefined): boolean {
  return role !== undefined && APPLICANT_SIDE_ROLES.includes(role);
}

/** Where a signed-in user lands: the /admin shell for staff and heads, /dashboard for applicants. */
export function homePathFor(
  role: UserRole | undefined,
): typeof PATHS.admin | typeof PATHS.dashboard {
  return isAdminRole(role) || isDepartmentHead(role) ? PATHS.admin : PATHS.dashboard;
}

// --- Trip completion and mileage (requirements §18, §21) --------------------------------------

/** Only the Transport In-Charge marks a trip completed; the server refuses everyone else. */
export function canMarkTripCompleted(role: UserRole | undefined): boolean {
  return isTransportInCharge(role);
}

/** The API also accepts mileage from the Administrator, though only the In-Charge has the page. */
export function canRecordMileage(role: UserRole | undefined): boolean {
  return isTransportInCharge(role) || isTransportAdministrator(role);
}
