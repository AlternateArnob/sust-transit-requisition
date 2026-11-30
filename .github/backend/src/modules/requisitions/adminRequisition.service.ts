import type { Knex } from "knex";
import { db } from "../../db/knex.js";
import { toIso } from "../../db/time.js";
import { isTransportAdministrator, isTransportInCharge } from "../../domain/permissions.js";
import { notFound } from "../../errors/AppError.js";
import { escapeLike, offsetFor, toPage, type Page } from "../../http/pagination.js";
import type { AuthUser } from "../../middleware/auth.js";
import type { AdminListQuery } from "./adminRequisition.schemas.js";
import { toRequisitionDto, type RequisitionDto } from "./requisition.mapper.js";
import { findRequisitionRow, type RequisitionRow } from "./requisition.repository.js";
import { loadParts, viewerOf } from "./requisition.service.js";

// The Transport Office's view of requisitions (Part 1 §12.9). Drafts are private to their owner
// and never appear here.

const IN_CHARGE_QUEUE = ["Recommended", "Pending on Transport Office"];
const APPROVED_TAB = ["Approved", "Completed", "Ready for Accounts"];

const inChargeQueue = (query: Knex.QueryBuilder) => query.whereIn("r.status", IN_CHARGE_QUEUE);

/** `Pending Administrator`, or `Partially Approved` while a trip still waits for a decision. */
const administratorQueue = (query: Knex.QueryBuilder) =>
  query.where((builder) =>
    builder
      .where("r.status", "Pending Administrator")
      .orWhere((partial) =>
        partial
          .where("r.status", "Partially Approved")
          .whereExists(
            db("trips as t")
              .select(db.raw("1"))
              .whereRaw("t.requisition_id = r.id")
              .where("t.status", "Pending"),
          ),
      ),
  );

/** The queue of the caller's role; a Super Admin sees both. */
export function roleQueue(query: Knex.QueryBuilder, user: AuthUser): void {
  if (isTransportInCharge(user.role)) inChargeQueue(query);
  else if (isTransportAdministrator(user.role)) administratorQueue(query);
  else {
    query.where((builder) =>
      builder.where((a) => inChargeQueue(a)).orWhere((b) => administratorQueue(b)),
    );
  }
}

function filtered(filters: AdminListQuery, user: AuthUser): Knex.QueryBuilder {
  const query = db("requisitions as r").whereNot("r.status", "Draft");
  if (filters.tab === "queue") roleQueue(query, user);
  else if (filters.tab === "approved") query.whereIn("r.status", APPROVED_TAB);
  else if (filters.tab === "rejected") query.where("r.status", "Rejected");

  if (filters.type) query.where("r.requisition_type", filters.type);
  if (filters.status) query.where("r.status", filters.status);
  if (filters.from) query.where("r.start_date", ">=", filters.from);
  if (filters.to) query.where("r.start_date", "<=", filters.to);
  if (filters.q) {
    const like = `%${escapeLike(filters.q)}%`;
    query.where((builder) =>
      builder
        .whereRaw("r.id LIKE ? ESCAPE '\\\\'", [like])
        .orWhereRaw("r.requester_name LIKE ? ESCAPE '\\\\'", [like])
        .orWhereRaw("r.purpose LIKE ? ESCAPE '\\\\'", [like])
        .orWhereRaw("r.department LIKE ? ESCAPE '\\\\'", [like]),
    );
  }
  return query;
}

/** `GET /admin/requisitions`: queues oldest first, the other tabs newest first. */
export async function list(user: AuthUser, filters: AdminListQuery): Promise<Page<RequisitionDto>> {
  const totalRow = await filtered(filters, user)
    .count<{ total: number | string }[]>({ total: "*" })
    .first();
  const total = Number(totalRow?.total ?? 0);

  const direction = filters.tab === "queue" ? "asc" : "desc";
  const rows = await filtered(filters, user)
    .leftJoin("files as f", "f.id", "r.supporting_document_file_id")
    .select<RequisitionRow[]>("r.*", "f.original_name as document_name")
    .orderBy("r.created_at", direction)
    .orderBy("r.id", direction)
    .limit(filters.pageSize)
    .offset(offsetFor(filters.page, filters.pageSize));

  const parts = await loadParts(rows, db);
  return toPage(
    parts.map((part) => toRequisitionDto(part, viewerOf(user))),
    filters.page,
    filters.pageSize,
    total,
  );
}

export interface RequisitionDetailDto extends RequisitionDto {
  mileageEntries: { tripId: string; distanceKm: number; recordedAt: string }[];
  slips: {
    confirmationSlips: { id: string; generatedAt: string }[];
    dutySlips: {
      id: string;
      driverId?: string;
      driverName: string;
      generatedAt: string;
      superseded: boolean;
    }[];
  };
}

/** `GET /admin/requisitions/:id`: the requisition with its mileage entries and slip history. */
export async function detail(user: AuthUser, id: string): Promise<RequisitionDetailDto> {
  const row = await findRequisitionRow(id);
  if (!row || row.status === "Draft") throw notFound("Requisition not found.");

  const [parts] = await loadParts([row], db);
  const [mileage, confirmation, duty] = await Promise.all([
    db("mileage_entries")
      .select("trip_id", "distance_km", "recorded_at")
      .where({ requisition_id: id })
      .orderBy("recorded_at")
      .orderBy("id"),
    db("confirmation_slips")
      .select("id", "generated_at")
      .where({ requisition_id: id })
      .orderBy("generated_at")
      .orderBy("id"),
    db("duty_slips")
      .select("id", "driver_id", "driver_name", "generated_at", "superseded_by_id")
      .where({ requisition_id: id })
      .orderBy("generated_at")
      .orderBy("id"),
  ]);

  return {
    ...toRequisitionDto(parts!, viewerOf(user)),
    mileageEntries: mileage.map((entry) => ({
      tripId: entry.trip_id as string,
      distanceKm: Number(entry.distance_km),
      recordedAt: toIso(entry.recorded_at as string) ?? "",
    })),
    slips: {
      confirmationSlips: confirmation.map((slip) => ({
        id: slip.id as string,
        generatedAt: toIso(slip.generated_at as string) ?? "",
      })),
      dutySlips: duty.map((slip) => ({
        id: slip.id as string,
        ...(slip.driver_id ? { driverId: slip.driver_id as string } : {}),
        driverName: slip.driver_name as string,
        generatedAt: toIso(slip.generated_at as string) ?? "",
        superseded: slip.superseded_by_id !== null,
      })),
    },
  };
}
