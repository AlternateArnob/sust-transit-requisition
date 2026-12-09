import type { Knex } from "knex";
import { db } from "../../db/knex.js";
import type { DbExecutor } from "../../db/transaction.js";
import { offsetFor } from "../../http/pagination.js";

// Queries of the approval authorities (Directory D6). An authority row is never deleted: revoking
// it keeps the row with who ended it and when, so the history can be listed.

export interface AuthorityRow {
  id: string;
  person_id: string;
  authority_type: "DepartmentHead" | "OfficeHead";
  unit_id: number;
  is_active: number;
  created_at: string;
  revoked_at: string | null;
  created_by: string | null;
  revoked_by: string | null;
  person_name: string;
  person_email: string;
  unit_name: string;
  unit_kind: "Department" | "Office";
  created_by_email: string | null;
  revoked_by_email: string | null;
}

const authoritySelect = (executor: DbExecutor) =>
  executor("approval_authorities as a")
    .join("directory_people as p", "p.id", "a.person_id")
    .join("directory_units as u", "u.id", "a.unit_id")
    .leftJoin("users as cb", "cb.id", "a.created_by")
    .leftJoin("users as rb", "rb.id", "a.revoked_by")
    .select<AuthorityRow[]>(
      "a.id",
      "a.person_id",
      "a.authority_type",
      "a.unit_id",
      "a.is_active",
      "a.created_at",
      "a.revoked_at",
      "a.created_by",
      "a.revoked_by",
      "p.full_name as person_name",
      "p.email as person_email",
      "u.name as unit_name",
      "u.kind as unit_kind",
      "cb.email as created_by_email",
      "rb.email as revoked_by_email",
    );

/** One authority; locked when asked (the authority row itself, not the joined tables). */
export async function findAuthority(
  id: string,
  executor: DbExecutor = db,
  lock = false,
): Promise<AuthorityRow | undefined> {
  if (lock) await executor("approval_authorities").where({ id }).forUpdate().first("id");
  return authoritySelect(executor).where("a.id", id).first();
}

export interface AuthorityFilter {
  personId?: string | undefined;
  unitId?: number | undefined;
  isActive?: boolean | undefined;
  page: number;
  pageSize: number;
}

/** Newest first, so the current holders and the latest changes are on top. */
export async function listAuthorities(
  filter: AuthorityFilter,
  executor: DbExecutor = db,
): Promise<{ rows: AuthorityRow[]; total: number }> {
  const apply = (query: Knex.QueryBuilder) => {
    if (filter.personId) query.where("a.person_id", filter.personId);
    if (filter.unitId !== undefined) query.where("a.unit_id", filter.unitId);
    if (filter.isActive !== undefined) query.where("a.is_active", filter.isActive ? 1 : 0);
    return query;
  };
  const [count] = await apply(executor("approval_authorities as a")).count({ total: "*" });
  const rows = await apply(authoritySelect(executor))
    .orderBy("a.created_at", "desc")
    .orderBy("a.id")
    .limit(filter.pageSize)
    .offset(offsetFor(filter.page, filter.pageSize));
  return { rows, total: Number(count?.total ?? 0) };
}

export async function findActiveAuthorityOf(
  executor: DbExecutor,
  personId: string,
  unitId: number,
): Promise<{ id: string } | undefined> {
  return executor("approval_authorities")
    .where({ person_id: personId, unit_id: unitId, is_active: 1 })
    .first<{ id: string } | undefined>("id");
}

export async function insertAuthority(
  executor: DbExecutor,
  row: {
    id: string;
    person_id: string;
    authority_type: "DepartmentHead" | "OfficeHead";
    unit_id: number;
    created_by: string;
  },
): Promise<void> {
  await executor("approval_authorities").insert({ ...row, is_active: 1 });
}

export async function revokeAuthority(
  executor: DbExecutor,
  id: string,
  revokedBy: string,
): Promise<void> {
  await executor("approval_authorities")
    .where({ id })
    .update({ is_active: 0, revoked_at: new Date(), revoked_by: revokedBy });
}

/** The directory person an account is linked to, or `null` for a system account. */
export async function directoryPersonOfUser(
  executor: DbExecutor,
  userId: string,
): Promise<string | null> {
  const row = await executor("users")
    .where({ id: userId })
    .first<{ directory_person_id: string | null } | undefined>("directory_person_id");
  return row?.directory_person_id ?? null;
}
