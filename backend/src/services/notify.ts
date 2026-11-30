import { v4 as uuid } from "uuid";
import type { NotificationLinkType, NotificationType, UserRole } from "../config/constants.js";
import type { DbExecutor } from "../db/transaction.js";
import { departmentScopeMatches } from "../domain/recommendation.js";

// Part 1 §13. Every notification has exactly one recipient and is created inside the transaction
// of the change that caused it. Step 19 adds the multi-recipient helpers and the read API.

export interface NewNotification {
  recipientUserId: string;
  type: NotificationType;
  message: string;
  linkType: NotificationLinkType;
  linkId: string;
  /** A second insert with the same key is ignored (idempotent retries). */
  dedupeKey?: string;
}

const MAX_MESSAGE_LENGTH = 1000;

export async function notifyUser(
  executor: DbExecutor,
  notification: NewNotification,
): Promise<void> {
  const row = {
    id: uuid(),
    recipient_user_id: notification.recipientUserId,
    type: notification.type,
    message: notification.message.slice(0, MAX_MESSAGE_LENGTH),
    link_type: notification.linkType,
    link_id: notification.linkId,
    dedupe_key: notification.dedupeKey ?? null,
  };
  const query = executor("notifications").insert(row);
  if (notification.dedupeKey) await query.onConflict("dedupe_key").ignore();
  else await query;
}

/** Same notification for several people (a user listed twice gets one row). */
export async function notifyUsers(
  executor: DbExecutor,
  recipientUserIds: readonly string[],
  notification: Omit<NewNotification, "recipientUserId" | "dedupeKey"> & {
    /** Each recipient gets `${dedupePrefix}:${recipientUserId}` as its dedupe key. */
    dedupePrefix?: string;
  },
): Promise<void> {
  const { dedupePrefix, ...rest } = notification;
  for (const recipientUserId of new Set(recipientUserIds)) {
    await notifyUser(executor, {
      ...rest,
      recipientUserId,
      ...(dedupePrefix ? { dedupeKey: `${dedupePrefix}:${recipientUserId}` } : {}),
    });
  }
}

// ---------------------------------------------------------------------------------------------
// Recipient resolution (port of the frontend's notificationUtils.ts; Part 1 §13). Every helper
// returns only verified, active accounts, so a deactivated person never receives work.
// ---------------------------------------------------------------------------------------------

interface HeadRow {
  id: string;
  head_of_department: string | null;
  head_of_office: string | null;
}

/** Ids of every active, verified user with `role`, oldest account first (a stable order). */
async function findActiveUserIds(executor: DbExecutor, role: UserRole): Promise<string[]> {
  const rows = await executor("users")
    .select<{ id: string }[]>("id")
    .where({ role, is_verified: 1, is_active: 1 })
    .orderBy("created_at")
    .orderBy("id");
  return rows.map((row) => row.id);
}

export const findTransportInCharge = (executor: DbExecutor): Promise<string[]> =>
  findActiveUserIds(executor, "TransportInCharge");

export const findTransportAdministrators = (executor: DbExecutor): Promise<string[]> =>
  findActiveUserIds(executor, "TransportAdministrator");

export const findSuperAdmins = (executor: DbExecutor): Promise<string[]> =>
  findActiveUserIds(executor, "SuperAdmin");

/**
 * The Department Heads who may recommend a requisition of `department` (Part 1 §11.11): verified
 * and active, and with that department or office as their scope (case-insensitive, trimmed).
 * `exceptUserId` keeps a head out of the list for their own requisition.
 */
export async function findDepartmentHeadsForRequisition(
  executor: DbExecutor,
  department: string | null | undefined,
  exceptUserId?: string,
): Promise<string[]> {
  if (!department || !department.trim()) return [];
  const heads = await executor("users")
    .select<HeadRow[]>(["id", "head_of_department", "head_of_office"])
    .where({ role: "DepartmentHead", is_verified: 1, is_active: 1 })
    .orderBy("created_at")
    .orderBy("id");
  return heads
    .filter((head) => head.id !== exceptUserId)
    .filter((head) =>
      departmentScopeMatches(department, {
        headOfDepartment: head.head_of_department,
        headOfOffice: head.head_of_office,
      }),
    )
    .map((head) => head.id);
}
