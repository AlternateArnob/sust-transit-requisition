import type { UserRole } from "@/types/user";

/**
 * The one place that turns a role code into the text people read. A Department Head account can
 * also be scoped to an office, so the label names both.
 */
const ROLE_LABELS: Record<UserRole, string> = {
  Applicant: "Applicant",
  DepartmentHead: "Department Head / Office Head",
  TransportInCharge: "TransportInCharge",
  TransportAdministrator: "TransportAdministrator",
  SuperAdmin: "SuperAdmin",
};

export function roleLabel(role: UserRole): string {
  return ROLE_LABELS[role] ?? role;
}
