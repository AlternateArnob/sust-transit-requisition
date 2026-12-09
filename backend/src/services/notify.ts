import { v4 as uuid } from "uuid";
import type { NotificationLinkType, NotificationType, UserRole } from "../config/constants.js";
import type { DbExecutor } from "../db/transaction.js";
import { findHeadsOfUnit, resolveRoutingUnitId, type RoutingSubject } from "./authority.js";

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
 * The heads who may recommend a requisition (Part 1 §11.11): the verified, active accounts with an
 * active authority on the unit it is routed to (Directory D6). `exceptUserId` keeps a head out of
 * the list for their own requisition.
 */
export async function findHeadsForRequisition(
  executor: DbExecutor,
  requisition: RoutingSubject,
  exceptUserId?: string,
): Promise<string[]> {
  const unitId = await resolveRoutingUnitId(executor, requisition);
  return findHeadsOfUnit(executor, unitId, exceptUserId);
}
