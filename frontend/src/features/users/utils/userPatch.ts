import type { ApiUser } from "@/shared/api/types";
import type { UpdateUserInput } from "@/shared/api/users";

/** The roles a Super Admin can give. Department Head is not one: it follows the authorities. */
export const SETTABLE_ROLES = [
  "Applicant",
  "TransportInCharge",
  "TransportAdministrator",
  "SuperAdmin",
] as const;

export type SettableRole = (typeof SETTABLE_ROLES)[number];

export interface UserFormValues {
  fullName: string;
  email: string;
  mobile: string;
  /** `DepartmentHead` only appears for an account that already is one; it is never sent. */
  role: SettableRole | "DepartmentHead";
}

/**
 * What changed between the account and the form, ready to send. Only changed fields go out: the
 * server refuses a name for an account whose identity comes from the university records, even an
 * unchanged one. An empty object means there is nothing to save.
 */
export function buildUserPatch(user: ApiUser, values: UserFormValues): UpdateUserInput {
  const patch: UpdateUserInput = {};
  if (!user.identityFromDirectory && values.fullName.trim() !== (user.fullName ?? "")) {
    patch.fullName = values.fullName.trim();
  }
  const email = values.email.trim().toLowerCase();
  if (email !== user.email) patch.email = email;
  if (values.mobile.trim() !== (user.mobile ?? "")) patch.mobile = values.mobile.trim();
  if (values.role !== user.role && values.role !== "DepartmentHead") patch.role = values.role;
  return patch;
}
