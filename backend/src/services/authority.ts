import type { Knex } from "knex";
import type { ApplicantProfile } from "../config/constants.js";
import type { DbExecutor } from "../db/transaction.js";
import { notFound } from "../errors/AppError.js";

// Directory D6: a head acts on a requisition through an active authority on the unit the
// requisition is routed to, not through a match of department names. One place decides this, so the
// recommender, the requisition view, file access and the notifications cannot drift apart.

/** The part of a requisition that says where it is routed. */
export interface RoutingSubject {
  routing_unit_id: number | null;
  department: string | null;
  applicant_profile: ApplicantProfile | null;
}

/** An active authority a person holds on one unit. */
export interface AuthorityRef {
  id: string;
  unitId: number;
}

/** Officers are routed by their office; Students and Teachers by their department. */
export const routingKindOf = (profile: ApplicantProfile | null): "Office" | "Department" =>
  profile === "Officer" ? "Office" : "Department";

/**
 * The unit a requisition is routed to: its `routing_unit_id` when it has one. Until the submit step
 * sets that column (Directory D7), a requisition without it is matched by its department text
 * against the directory, with the same rule the migration used to fill the column.
 */
export async function resolveRoutingUnitId(
  executor: DbExecutor,
  subject: RoutingSubject,
): Promise<number | null> {
  if (subject.routing_unit_id !== null) return subject.routing_unit_id;
  const name = subject.department?.trim().toLowerCase();
  if (!name) return null;
  const unit = await executor("directory_units")
    .where({ kind: routingKindOf(subject.applicant_profile) })
    .whereRaw("LOWER(TRIM(name)) = ?", [name])
    .first<{ id: number } | undefined>("id");
  return unit?.id ?? null;
}

/** The active authority `userId` holds on `unitId` through the linked directory person, if any. */
export async function findActiveAuthority(
  executor: DbExecutor,
  userId: string,
  unitId: number | null,
): Promise<AuthorityRef | null> {
  if (unitId === null) return null;
  const row = await executor("approval_authorities as a")
    .join("users as u", "u.directory_person_id", "a.person_id")
    .where({ "u.id": userId, "a.unit_id": unitId, "a.is_active": 1 })
    .orderBy("a.created_at")
    .first<{ id: string; unitId: number } | undefined>("a.id as id", "a.unit_id as unitId");
  return row ?? null;
}

/**
 * The authority that lets `user` act on a requisition routed to `unitId`. Anyone without one gets
 * the same 404 as for a requisition that does not exist, so its existence is not revealed.
 */
export async function assertActiveAuthority(
  executor: DbExecutor,
  user: { id: string },
  unitId: number | null,
): Promise<AuthorityRef> {
  const authority = await findActiveAuthority(executor, user.id, unitId);
  if (!authority) throw notFound("Requisition not found.");
  return authority;
}

/** The units `userId` holds an active authority on. */
export async function activeAuthorityUnitIds(
  executor: DbExecutor,
  userId: string,
): Promise<number[]> {
  const rows = await executor("approval_authorities as a")
    .join("users as u", "u.directory_person_id", "a.person_id")
    .where({ "u.id": userId, "a.is_active": 1 })
    .distinct("a.unit_id")
    .select<{ unit_id: number }[]>();
  return rows.map((row) => row.unit_id);
}

/**
 * The active, verified accounts that hold an active authority on `unitId`, oldest first.
 * `exceptUserId` keeps a head out of the list for their own requisition.
 */
export async function findHeadsOfUnit(
  executor: DbExecutor,
  unitId: number | null,
  exceptUserId?: string,
): Promise<string[]> {
  if (unitId === null) return [];
  const rows = await executor("approval_authorities as a")
    .join("users as u", "u.directory_person_id", "a.person_id")
    .where({ "a.unit_id": unitId, "a.is_active": 1, "u.is_active": 1, "u.is_verified": 1 })
    .distinct("u.id", "u.created_at")
    .orderBy("u.created_at")
    .orderBy("u.id")
    .select<{ id: string }[]>();
  return rows.map((row) => row.id).filter((id) => id !== exceptUserId);
}

/** Of `unitIds`, those that have at least one active, verified head. */
export async function unitsWithHead(
  executor: DbExecutor,
  unitIds: readonly number[],
): Promise<Set<number>> {
  if (unitIds.length === 0) return new Set();
  const rows = await executor("approval_authorities as a")
    .join("users as u", "u.directory_person_id", "a.person_id")
    .whereIn("a.unit_id", unitIds)
    .where({ "a.is_active": 1, "u.is_active": 1, "u.is_verified": 1 })
    .distinct("a.unit_id")
    .select<{ unit_id: number }[]>();
  return new Set(rows.map((row) => row.unit_id));
}

/**
 * Narrows a query on `requisitions as r` to those routed to one of `unitIds`: by `routing_unit_id`,
 * or (while that column is still empty, until Directory D7) by the department text, as
 * `resolveRoutingUnitId` does. An empty list matches nothing.
 */
export function whereRoutedTo(query: Knex.QueryBuilder, unitIds: number[]): Knex.QueryBuilder {
  if (unitIds.length === 0) return query.whereRaw("1 = 0");
  return query
    .joinRaw(
      `LEFT JOIN directory_units ru
         ON ru.kind = IF(r.applicant_profile = 'Officer', 'Office', 'Department')
        AND LOWER(TRIM(ru.name)) = LOWER(TRIM(r.department))`,
    )
    .whereRaw(
      `COALESCE(r.routing_unit_id, ru.id) IN (${unitIds.map(() => "?").join(", ")})`,
      unitIds,
    );
}
