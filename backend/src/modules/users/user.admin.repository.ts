import type { UserRole } from "../../config/constants.js";
import { db } from "../../db/knex.js";
import type { DbExecutor } from "../../db/transaction.js";
import { escapeLike, offsetFor } from "../../http/pagination.js";
import {
  DIRECTORY_IDENTITY_COLUMNS,
  identityOfJoinedRow,
  joinDirectoryIdentity,
  toUserRecord,
  type JoinedDirectoryColumns,
  type UserRecord,
  type UserRow,
} from "./user.repository.js";

// Queries used only by the Super Admin account management (Part 1 §12.4).

/** The sort expressions; a linked account sorts by its directory name. */
export const USER_SORT_COLUMNS = {
  createdAt: "users.created_at",
  fullName: "COALESCE(dp.full_name, users.full_name)",
  email: "users.email",
  role: "users.role",
} as const;
export type UserSortKey = keyof typeof USER_SORT_COLUMNS;

export interface UserListFilter {
  role?: UserRole;
  isActive?: boolean;
  q?: string;
  sort: UserSortKey;
  direction: "asc" | "desc";
  page: number;
  pageSize: number;
}

export async function listUsers(
  filter: UserListFilter,
  executor: DbExecutor = db,
): Promise<{ rows: UserRecord[]; total: number }> {
  const base = joinDirectoryIdentity(executor<UserRow>("users"));
  if (filter.role) base.where("users.role", filter.role);
  if (filter.isActive !== undefined) base.where("users.is_active", filter.isActive ? 1 : 0);
  if (filter.q) {
    const like = `%${escapeLike(filter.q)}%`;
    base.where((qb) =>
      qb
        .whereRaw("users.email LIKE ? ESCAPE '\\\\'", [like])
        .orWhereRaw("COALESCE(dp.full_name, users.full_name) LIKE ? ESCAPE '\\\\'", [like])
        .orWhereRaw("users.mobile LIKE ? ESCAPE '\\\\'", [like]),
    );
  }

  const [{ total }] = (await base.clone().count({ total: "*" })) as [{ total: number | string }];
  const rows = (await base
    .clone()
    .select("users.*", ...DIRECTORY_IDENTITY_COLUMNS)
    // `id` makes the order total, so paging never repeats or skips a row.
    .orderByRaw(`${USER_SORT_COLUMNS[filter.sort]} ${filter.direction === "desc" ? "DESC" : "ASC"}`)
    .orderBy("users.id")
    .limit(filter.pageSize)
    .offset(offsetFor(filter.page, filter.pageSize))) as Array<UserRow & JoinedDirectoryColumns>;

  return {
    rows: rows.map((row) => toUserRecord(row, identityOfJoinedRow(row))),
    total: Number(total),
  };
}

/**
 * Locks every active Super Admin row, in id order. Two requests that could each remove "another"
 * Super Admin therefore run one after the other and the second sees the true count.
 */
export async function lockActiveSuperAdmins(executor: DbExecutor): Promise<string[]> {
  const rows = await executor<UserRow>("users")
    .where({ role: "SuperAdmin", is_active: 1 })
    .select("id")
    .orderBy("id")
    .forUpdate();
  return rows.map((row) => row.id);
}

export async function emailBelongsToOtherUser(
  email: string,
  exceptUserId: string,
  executor: DbExecutor,
): Promise<boolean> {
  const row = await executor("users").where({ email }).whereNot({ id: exceptUserId }).first("id");
  return row !== undefined;
}

export async function insertUser(
  executor: DbExecutor,
  row: {
    id: string;
    email: string;
    role: UserRole;
    full_name: string;
    password_hash: string;
  },
): Promise<void> {
  await executor("users").insert({ ...row, is_verified: 1, is_active: 1 });
}

/** An Applicant account a Super Admin creates for a directory person: verified, active, typed password. */
export async function insertAdminCreatedApplicant(
  executor: DbExecutor,
  row: { id: string; email: string; directory_person_id: string; password_hash: string },
): Promise<void> {
  await executor("users").insert({
    ...row,
    role: "Applicant",
    is_verified: 1,
    is_active: 1,
    created_by_admin: 1,
    must_change_password: 1,
  });
}

export interface AdminUserColumns {
  full_name?: string;
  email?: string;
  mobile?: string | null;
  role?: UserRole;
  is_active?: 0 | 1;
}

export async function updateUserColumns(
  executor: DbExecutor,
  id: string,
  columns: AdminUserColumns,
): Promise<void> {
  await executor("users").where({ id }).update(columns);
}

export async function countRequisitionsOwnedBy(
  executor: DbExecutor,
  userId: string,
): Promise<number> {
  const row = await executor("requisitions")
    .where({ requester_id: userId })
    .count({ n: "*" })
    .first();
  return Number(row?.n ?? 0);
}

/** Tables whose rows record something this account did; they keep pointing at it. */
const HISTORY_COLUMNS: readonly [table: string, column: string][] = [
  ["requisitions", "requester_id"],
  ["requisitions", "recommender_id"],
  ["allocations", "allocated_by"],
  ["allocation_history", "actor_user_id"],
  ["confirmation_slips", "generated_by"],
  ["duty_slips", "generated_by"],
  ["mileage_entries", "recorded_by"],
];

/** True when the account owns or took part in any requisition, allocation, slip or mileage record. */
export async function hasHistory(executor: DbExecutor, userId: string): Promise<boolean> {
  for (const [table, column] of HISTORY_COLUMNS) {
    const row = await executor(table)
      .where({ [column]: userId })
      .first(column);
    if (row !== undefined) return true;
  }
  return false;
}

/**
 * Erases an account that has history: the login, email, name, signature link, mobile and directory
 * link are removed and the row becomes "Deleted user". The row itself stays, so the records that
 * point at it keep working. `placeholderEmail` must be unique.
 */
export async function eraseUserRow(
  executor: DbExecutor,
  userId: string,
  placeholderEmail: string,
): Promise<void> {
  await executor("users")
    .where({ id: userId })
    .update({
      email: placeholderEmail,
      full_name: "Deleted user",
      mobile: null,
      password_hash: null,
      signature_file_id: null,
      applicant_profile: null,
      student_reg_number: null,
      department: null,
      office: null,
      designation: null,
      head_of_department: null,
      head_of_office: null,
      directory_person_id: null,
      is_active: 0,
      is_verified: 0,
      must_change_password: 0,
      failed_login_count: 0,
      locked_until: null,
      token_version: executor.raw("token_version + 1"),
    });
}
