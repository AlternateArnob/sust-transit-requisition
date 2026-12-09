import type { AccountAccessReport } from "@/shared/api/users";

const AUTHORITY_TYPE_LABEL = {
  DepartmentHead: "Department Head",
  OfficeHead: "Office Head",
} as const;

/** "IICT (Department Head), Registrar Office (Office Head)": what the account is head of. */
export function describeAuthorities(authorities: AccountAccessReport["authorities"]): string {
  return authorities
    .map((authority) => `${authority.unit.name} (${AUTHORITY_TYPE_LABEL[authority.type]})`)
    .join(", ");
}

/** The typed confirmation for a permanent delete: the account's email, letter case aside. */
export function emailMatches(typed: string, email: string): boolean {
  return typed.trim().toLowerCase() === email.trim().toLowerCase();
}

/** What the Super Admin is told once a delete went through. */
export function deleteNotice(outcome: "deleted" | "erased", name: string): string {
  return outcome === "deleted"
    ? `${name}'s account was deleted.`
    : `${name}'s account was deleted. Its requisitions and slips are kept, shown as "Deleted user".`;
}
