import type { UserRole } from "../config/constants.js";
import type { DbExecutor } from "../db/transaction.js";

// Directory D6: `DepartmentHead` is not something an account is made, it is what an account is while
// its person holds at least one active authority. The route guards and the screens read the role, so
// it is kept in step with the authorities in the same transaction that changes them.

export interface HeadRoleChange {
  userId: string;
  before: UserRole;
  after: UserRole;
}

/**
 * Sets the linked account of `personId` to `DepartmentHead` while the person has an active authority
 * (a department or an office) and back to `Applicant` when none is left. Only those two roles are
 * ever touched: a Transport or Super Admin account keeps its role. Returns the change, or `null`
 * when there is no account or nothing to change. Call it after the authorities were written.
 */
export async function syncHeadRole(
  executor: DbExecutor,
  personId: string,
): Promise<HeadRoleChange | null> {
  const account = await executor("users")
    .where({ directory_person_id: personId })
    .forUpdate()
    .first<{ id: string; role: UserRole } | undefined>("id", "role");
  if (!account) return null;

  const held = await executor("approval_authorities")
    .where({ person_id: personId, is_active: 1 })
    .count({ n: "*" })
    .first();
  const holdsAuthority = Number(held?.n ?? 0) > 0;

  let after: UserRole | null = null;
  if (holdsAuthority && account.role === "Applicant") after = "DepartmentHead";
  if (!holdsAuthority && account.role === "DepartmentHead") after = "Applicant";
  if (after === null) return null;

  await executor("users").where({ id: account.id }).update({ role: after });
  return { userId: account.id, before: account.role, after };
}
