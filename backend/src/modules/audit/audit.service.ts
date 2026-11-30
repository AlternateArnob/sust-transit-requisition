import { toIso } from "../../db/time.js";
import { toPage, type Page } from "../../http/pagination.js";
import { listAuditRows, type AuditRow } from "./audit.repository.js";
import { toLowerBound, toUpperBound, type ListAuditLogsQuery } from "./audit.schemas.js";

/** One audit entry as the API returns it. */
export interface AuditLogDto {
  id: string;
  actorUserId: string | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string;
  before: unknown;
  after: unknown;
  ip: string | null;
  requestId: string | null;
  createdAt: string;
}

/** JSON columns come back parsed from MySQL; a server that returns text gets it parsed here. */
function parseJson(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export function toAuditLogDto(row: AuditRow): AuditLogDto {
  return {
    id: String(row.id), // BIGINT: a string, so a large id never loses precision in JSON
    actorUserId: row.actor_user_id,
    actorRole: row.actor_role,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    before: parseJson(row.before_json),
    after: parseJson(row.after_json),
    ip: row.ip,
    requestId: row.request_id,
    createdAt: toIso(row.created_at) ?? "",
  };
}

/** `GET /audit-logs`: read-only, newest first. Nothing in the API can change or delete a row. */
export async function listAuditLogs(query: ListAuditLogsQuery): Promise<Page<AuditLogDto>> {
  const { rows, total } = await listAuditRows({
    entityType: query.entityType,
    entityId: query.entityId,
    actorId: query.actorId,
    action: query.action,
    from: query.from ? toLowerBound(query.from) : undefined,
    to: query.to ? toUpperBound(query.to) : undefined,
    page: query.page,
    pageSize: query.pageSize,
  });
  return toPage(rows.map(toAuditLogDto), query.page, query.pageSize, total);
}
