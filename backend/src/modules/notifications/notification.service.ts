import type { Knex } from "knex";
import { db } from "../../db/knex.js";
import { toIso } from "../../db/time.js";
import { notFound } from "../../errors/AppError.js";
import { offsetFor, toPage, type Page } from "../../http/pagination.js";
import type { AuthUser } from "../../middleware/auth.js";
import type { NotificationLinkType } from "../../config/constants.js";
import type { NotificationListQuery } from "./notification.schemas.js";

// The read side of notifications (Part 1 §12.15). Rows are created by `services/notify.ts` inside
// the workflow transactions; here a person can only ever see and change their own.

export interface NotificationDto {
  id: string;
  type: string;
  message: string;
  /** `created_at`, ISO-8601 UTC. */
  timestamp: string;
  linkType: NotificationLinkType;
  linkId: string;
  recipientUserId: string;
  isRead: boolean;
}

interface NotificationRow {
  id: string;
  recipient_user_id: string;
  type: string;
  message: string;
  link_type: NotificationLinkType;
  link_id: string;
  is_read: number | boolean;
  created_at: string | Date;
}

/** Types that put a requisition in front of a Department Head ("Request" nav badge, §12.15). */
export const RECOMMENDATION_NOTIFICATION_TYPES = ["New Requisition", "Resubmission"] as const;

/** Runs `SELECT COUNT(*)` on a query builder and returns a plain number. */
const countOf = async (builder: Knex.QueryBuilder): Promise<number> => {
  const row = await builder.count<{ total: number | string }[]>({ total: "*" }).first();
  return Number(row?.total ?? 0);
};

const toDto = (row: NotificationRow): NotificationDto => ({
  id: row.id,
  type: row.type,
  message: row.message,
  timestamp: toIso(row.created_at)!,
  linkType: row.link_type,
  linkId: row.link_id,
  recipientUserId: row.recipient_user_id,
  isRead: Boolean(row.is_read),
});

export async function listOwn(
  user: AuthUser,
  query: NotificationListQuery,
): Promise<Page<NotificationDto>> {
  const scope = () => {
    const builder = db("notifications").where({ recipient_user_id: user.id });
    if (query.unreadOnly) builder.where({ is_read: 0 });
    return builder;
  };
  const total = await countOf(scope());
  const rows = await scope()
    .select<NotificationRow[]>("*")
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(query.pageSize)
    .offset(offsetFor(query.page, query.pageSize));
  return toPage(rows.map(toDto), query.page, query.pageSize, total);
}

export interface UnreadCount {
  count: number;
  /** Unread "needs your recommendation" items; always 0 for anyone but a Department Head. */
  recommendationsCount: number;
}

export async function unreadCount(user: AuthUser): Promise<UnreadCount> {
  const unread = () => db("notifications").where({ recipient_user_id: user.id, is_read: 0 });
  const count = await countOf(unread());
  const recommendationsCount =
    user.role === "DepartmentHead"
      ? await countOf(unread().whereIn("type", [...RECOMMENDATION_NOTIFICATION_TYPES]))
      : 0;
  return { count, recommendationsCount };
}

/** Marks one of the caller's own notifications read. Someone else's id answers 404 (§7.4). */
export async function markRead(user: AuthUser, id: string): Promise<NotificationDto> {
  const where = { id, recipient_user_id: user.id };
  const existing = await db("notifications").where(where).first<NotificationRow | undefined>();
  if (!existing) throw notFound("Notification not found.");
  if (!existing.is_read) {
    await db("notifications")
      .where({ ...where, is_read: 0 })
      .update({ is_read: 1, read_at: db.raw("CURRENT_TIMESTAMP(3)") });
  }
  const updated = await db("notifications").where(where).first<NotificationRow>();
  return toDto(updated);
}

export async function markAllRead(user: AuthUser): Promise<void> {
  await db("notifications")
    .where({ recipient_user_id: user.id, is_read: 0 })
    .update({ is_read: 1, read_at: db.raw("CURRENT_TIMESTAMP(3)") });
}
