import type { Knex } from "knex";
import { db } from "../db/knex.js";
import { getFileStore } from "./fileStore.js";

// One-off clean-up of the accounts created before the university directory existed (the test
// accounts). Scope: Applicant and Department Head accounts with no directory link, and what hangs
// off them. Every other role, and every account linked to a directory person, is never touched.
// Audit rows are history and are kept.

export interface PurgeCounts {
  accounts: number;
  requisitions: number;
  trips: number;
  allocations: number;
  dutySlips: number;
  confirmationSlips: number;
  mileageEntries: number;
  notifications: number;
  files: number;
  otpChallenges: number;
  refreshTokens: number;
  idempotencyKeys: number;
}

export interface PurgeResult {
  /** True when rows were deleted; false for a dry run. */
  applied: boolean;
  counts: PurgeCounts;
  /** Why nothing can be deleted; empty when the purge is safe. */
  blockers: string[];
}

const CHUNK = 500;
const PURGED_ROLES = ["Applicant", "DepartmentHead"];

const chunks = <T>(items: T[]): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) out.push(items.slice(i, i + CHUNK));
  return out;
};

async function count(
  trx: Knex.Transaction,
  table: string,
  column: string,
  values: string[],
): Promise<number> {
  let total = 0;
  for (const part of chunks(values)) {
    const row = await trx(table).whereIn(column, part).count({ n: "*" }).first();
    total += Number(row?.n ?? 0);
  }
  return total;
}

async function remove(
  trx: Knex.Transaction,
  table: string,
  column: string,
  values: string[],
): Promise<void> {
  for (const part of chunks(values)) await trx(table).whereIn(column, part).delete();
}

/**
 * Counts what would go (`apply: false`) or deletes it in one transaction (`apply: true`). Nothing
 * is deleted when a blocker exists: a requisition of an account that stays that still depends on
 * something of an account that would go.
 */
export async function purgeTestAccounts(options: { apply: boolean }): Promise<PurgeResult> {
  const storageNames: string[] = [];
  const result = await db.transaction(async (trx): Promise<PurgeResult> => {
    const users = await trx("users")
      .whereIn("role", PURGED_ROLES)
      .whereNull("directory_person_id")
      .select<{ id: string; email: string }[]>("id", "email");
    const userIds = users.map((user) => user.id);
    const emails = users.map((user) => user.email);

    const requisitionIds: string[] = [];
    for (const part of chunks(userIds)) {
      const rows = await trx("requisitions").whereIn("requester_id", part).select("id");
      requisitionIds.push(...rows.map((row) => row.id as string));
    }
    const files: { id: string; storage_name: string }[] = [];
    for (const part of chunks(userIds)) {
      files.push(
        ...(await trx("files")
          .whereIn("owner_user_id", part)
          .select<{ id: string; storage_name: string }[]>("id", "storage_name")),
      );
    }
    const fileIds = files.map((file) => file.id);

    let notifications = 0;
    notifications += await count(trx, "notifications", "recipient_user_id", userIds);
    for (const part of chunks(requisitionIds)) {
      const row = await trx("notifications")
        .where("link_type", "requisition")
        .whereIn("link_id", part)
        .whereNotIn("recipient_user_id", userIds.length > 0 ? userIds : [""])
        .count({ n: "*" })
        .first();
      notifications += Number(row?.n ?? 0);
    }

    const counts: PurgeCounts = {
      accounts: userIds.length,
      requisitions: requisitionIds.length,
      trips: await count(trx, "trips", "requisition_id", requisitionIds),
      allocations: await count(trx, "allocations", "requisition_id", requisitionIds),
      dutySlips: await count(trx, "duty_slips", "requisition_id", requisitionIds),
      confirmationSlips: await count(trx, "confirmation_slips", "requisition_id", requisitionIds),
      mileageEntries: await count(trx, "mileage_entries", "requisition_id", requisitionIds),
      notifications,
      files: files.length,
      otpChallenges: await count(trx, "otp_challenges", "email", emails),
      refreshTokens: await count(trx, "refresh_tokens", "user_id", userIds),
      idempotencyKeys: await count(trx, "idempotency_keys", "user_id", userIds),
    };

    const blockers: string[] = [];
    const staying = (qb: Knex.QueryBuilder) =>
      qb.whereNotIn("requisition_id", requisitionIds.length > 0 ? requisitionIds : [""]);
    let signed = 0;
    for (const part of chunks(fileIds)) {
      const row = await trx("requisitions")
        .whereNotIn("id", requisitionIds.length > 0 ? requisitionIds : [""])
        .where((q) =>
          q
            .whereIn("requester_signature_file_id", part)
            .orWhereIn("recommender_signature_file_id", part),
        )
        .count({ n: "*" })
        .first();
      signed += Number(row?.n ?? 0);
    }
    if (signed > 0) {
      blockers.push(
        `${signed} requisition(s) of an account that stays carry a signature of an account that would be deleted.`,
      );
    }
    let allocated = 0;
    for (const part of chunks(userIds)) {
      const row = await staying(trx("allocations").whereIn("allocated_by", part))
        .count({ n: "*" })
        .first();
      allocated += Number(row?.n ?? 0);
    }
    if (allocated > 0) {
      blockers.push(
        `${allocated} allocation(s) of other requisitions were made by an account that would be deleted.`,
      );
    }

    if (!options.apply || blockers.length > 0 || userIds.length === 0) {
      return { applied: false, counts, blockers };
    }

    // Children first; the cascading foreign keys remove trips, allocations, slips and mileage.
    await remove(trx, "allocation_history", "requisition_id", requisitionIds);
    await remove(trx, "requisitions", "id", requisitionIds);
    for (const part of chunks(requisitionIds)) {
      await trx("notifications")
        .where("link_type", "requisition")
        .whereIn("link_id", part)
        .delete();
    }
    await remove(trx, "files", "id", fileIds);
    await remove(trx, "otp_challenges", "email", emails);
    // Removes refresh tokens, notifications and idempotency keys with the accounts.
    await remove(trx, "users", "id", userIds);

    storageNames.push(...files.map((file) => file.storage_name));
    return { applied: true, counts, blockers };
  });

  // Disk driver only: the bytes of the deleted files. The database driver deleted them already.
  for (const storageName of storageNames) await getFileStore().discard(storageName);
  return result;
}
