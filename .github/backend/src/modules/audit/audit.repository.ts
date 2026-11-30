import { db } from "../../db/knex.js";
import type { DbExecutor } from "../../db/transaction.js";
import { offsetFor } from "../../http/pagination.js";

/** A row of `audit_logs` (Part 1 §10.2). JSON columns arrive parsed (or as text on some servers). */
export interface AuditRow {
  id: number | string;
  actor_user_id: string | null;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  before_json: unknown;
  after_json: unknown;
  ip: string | null;
  request_id: string | null;
  created_at: string;
}

export interface AuditFilter {
  entityType?: string;
  entityId?: string;
  actorId?: string;
  action?: string;
  /** Inclusive. */
  from?: Date;
  /** Exclusive. */
  to?: Date;
  page: number;
  pageSize: number;
}

export async function listAuditRows(
  filter: AuditFilter,
  executor: DbExecutor = db,
): Promise<{ rows: AuditRow[]; total: number }> {
  const base = executor<AuditRow>("audit_logs");
  if (filter.entityType) base.where("entity_type", filter.entityType);
  if (filter.entityId) base.where("entity_id", filter.entityId);
  if (filter.actorId) base.where("actor_user_id", filter.actorId);
  if (filter.action) base.where("action", filter.action);
  if (filter.from) base.where("created_at", ">=", filter.from);
  if (filter.to) base.where("created_at", "<", filter.to);

  const [{ total }] = (await base.clone().count({ total: "*" })) as [{ total: number | string }];
  const rows = await base
    .clone()
    .select("*")
    // Newest first; `id` makes the order total, so paging never repeats or skips a row.
    .orderBy([
      { column: "created_at", order: "desc" },
      { column: "id", order: "desc" },
    ])
    .limit(filter.pageSize)
    .offset(offsetFor(filter.page, filter.pageSize));

  return { rows, total: Number(total) };
}
