import type { ApplicantProfile, DirectoryKind } from "../../config/constants.js";
import type { DbExecutor } from "../../db/transaction.js";

// Queries of the CSV import (Requirements v3 §2.1). The stored preview is a row of
// `directory_import_batches`; units and designations are locked while a confirm re-checks the rows,
// so a deactivation cannot slip in between the check and the write.

const CHUNK = 500;

export interface MatchUnitRow {
  id: number;
  kind: DirectoryKind;
  name: string;
  short_code: string | null;
  is_active: number;
}

export interface MatchDesignationRow {
  id: number;
  name: string;
  is_active: number;
}

export interface ExistingPersonRow {
  id: string;
  email: string;
  full_name: string;
  profile: ApplicantProfile;
  department_id: number | null;
  office_id: number | null;
  designation_id: number | null;
  registration_number: string | null;
  mobile: string | null;
}

export interface BatchRow {
  id: string;
  status: "pending" | "applied" | "expired";
  payload: unknown;
  result: unknown;
  expires_at: string | Date;
}

const chunks = <T>(items: readonly T[]): T[][] => {
  const out: T[][] = [];
  for (let start = 0; start < items.length; start += CHUNK)
    out.push(items.slice(start, start + CHUNK));
  return out;
};

export async function listUnits(executor: DbExecutor, lock: boolean): Promise<MatchUnitRow[]> {
  const query = executor("directory_units").select("id", "kind", "name", "short_code", "is_active");
  return lock ? query.forUpdate() : query;
}

export async function listDesignations(
  executor: DbExecutor,
  lock: boolean,
): Promise<MatchDesignationRow[]> {
  const query = executor("designations").select("id", "name", "is_active");
  return lock ? query.forUpdate() : query;
}

export async function findPeopleByEmails(
  executor: DbExecutor,
  emails: readonly string[],
  lock: boolean,
): Promise<ExistingPersonRow[]> {
  const rows: ExistingPersonRow[] = [];
  for (const part of chunks(emails)) {
    const query = executor("directory_people")
      .whereIn("email", part)
      .select(
        "id",
        "email",
        "full_name",
        "profile",
        "department_id",
        "office_id",
        "designation_id",
        "registration_number",
        "mobile",
      );
    rows.push(...(await (lock ? query.forUpdate() : query)));
  }
  return rows;
}

export async function findRegistrationOwners(
  executor: DbExecutor,
  registrationNumbers: readonly string[],
): Promise<Array<{ id: string; registration_number: string }>> {
  const rows: Array<{ id: string; registration_number: string }> = [];
  for (const part of chunks(registrationNumbers)) {
    rows.push(
      ...(await executor("directory_people")
        .whereIn("registration_number", part)
        .select("id", "registration_number")),
    );
  }
  return rows;
}

/** The people (among `ids`) who hold an active approval authority. */
export async function peopleWithActiveAuthority(
  executor: DbExecutor,
  ids: readonly string[],
): Promise<Set<string>> {
  const found = new Set<string>();
  for (const part of chunks(ids)) {
    const rows = await executor("approval_authorities")
      .whereIn("person_id", part)
      .andWhere({ is_active: 1 })
      .distinct("person_id");
    for (const row of rows) found.add(String(row.person_id));
  }
  return found;
}

export async function insertBatch(
  executor: DbExecutor,
  batch: { id: string; createdBy: string; payload: unknown; expiresAt: Date },
): Promise<void> {
  await executor("directory_import_batches").insert({
    id: batch.id,
    created_by: batch.createdBy,
    payload: JSON.stringify(batch.payload),
    expires_at: batch.expiresAt,
  });
}

export async function findBatch(
  executor: DbExecutor,
  id: string,
  lock: boolean,
): Promise<BatchRow | undefined> {
  const query = executor("directory_import_batches")
    .where({ id })
    .first("id", "status", "payload", "result", "expires_at");
  return lock ? query.forUpdate() : query;
}

export async function markBatchApplied(
  executor: DbExecutor,
  id: string,
  result: unknown,
): Promise<void> {
  await executor("directory_import_batches")
    .where({ id })
    .update({ status: "applied", result: JSON.stringify(result) });
}
