import { v4 as uuid } from "uuid";
import type {
  ApplicantProfile,
  ApplicationStatus,
  RequestedVehicleCategory,
  RequisitionType,
  TripStatus,
  VehicleCategory,
} from "../../config/constants.js";
import { db } from "../../db/knex.js";
import type { DbExecutor } from "../../db/transaction.js";
import type { PreparedTrip } from "./requisition.validation.js";

/** A `requisitions` row (Part 1 §10.2); DATE columns arrive as `YYYY-MM-DD` strings. */
export interface RequisitionRow {
  id: string;
  requester_id: string;
  requester_name: string;
  applicant_profile: ApplicantProfile | null;
  department: string | null;
  /** The unit the requisition is routed to; empty until Directory D7 sets it at submit. */
  routing_unit_id: number | null;
  // Snapshots (Directory D7): what the directory said when the requisition was submitted and when
  // it was recommended, so a later transfer, rename or change of head does not rewrite old records.
  requester_email: string | null;
  requester_designation: string | null;
  requester_signature_file_id: string | null;
  recommender_email: string | null;
  recommender_department: string | null;
  recommender_designation: string | null;
  recommender_signature_file_id: string | null;
  recommender_authority_id: string | null;
  contact_number: string | null;
  requisition_type: RequisitionType;
  purpose: string;
  start_date: string | null;
  end_date: string | null;
  schedule_type: "Single";
  status: ApplicationStatus;
  recommender_id: string | null;
  recommender_name: string | null;
  recommender_message: string | null;
  recommended_at: string | null;
  transport_office_remarks: string | null;
  send_back_note: string | null;
  sent_back_by: string | null;
  sent_back_at: string | null;
  resubmitted_at: string | null;
  supporting_document_file_id: string | null;
  created_at: string;
  updated_at: string;
  /** Joined from `files` by the list/detail queries (not by locking reads). */
  document_name?: string | null;
}

export interface TripRow {
  id: string;
  requisition_id: string;
  position: number;
  trip_date: string;
  start_time: string;
  end_time: string;
  vehicle_category: RequestedVehicleCategory;
  route: string;
  /** JSON column: parsed by the driver, a string only if a different driver is configured. */
  stoppage_sequence: string[] | string;
  passenger_groups: string[] | string;
  status: TripStatus;
  rejection_reason: string | null;
  rejection_remarks: string | null;
}

export interface AllocationRow {
  id: string;
  trip_id: string;
  requisition_id: string;
  vehicle_id: string;
  registration_number: string;
  vehicle_category: VehicleCategory;
  driver_id: string | null;
  driver_name: string | null;
  driver_phone: string | null;
}

export interface MileageRow {
  requisition_id: string;
  trip_id: string;
  distance_km: string | number;
}

type Options = { forUpdate?: boolean };

/** One requisition by number. With `forUpdate` the row is locked (no join, so only it is locked). */
export async function findRequisitionRow(
  id: string,
  executor: DbExecutor = db,
  options: Options = {},
): Promise<RequisitionRow | null> {
  if (options.forUpdate) {
    const locked = await executor("requisitions")
      .select<RequisitionRow[]>("*")
      .where({ id })
      .forUpdate()
      .first();
    return locked ?? null;
  }
  const row = await withDocumentName(executor).where("r.id", id).first();
  return row ?? null;
}

/** `requisitions` plus the supporting document's file name. */
const withDocumentName = (executor: DbExecutor) =>
  executor("requisitions as r")
    .leftJoin("files as f", "f.id", "r.supporting_document_file_id")
    .select<RequisitionRow[]>("r.*", "f.original_name as document_name");

/** A user's own requisitions, newest first (`limit` keeps only the newest few). */
export async function listRequisitionRowsByRequester(
  requesterId: string,
  executor: DbExecutor = db,
  limit?: number,
): Promise<RequisitionRow[]> {
  const query = withDocumentName(executor)
    .where("r.requester_id", requesterId)
    .orderBy("r.created_at", "desc")
    .orderBy("r.id", "desc");
  if (limit !== undefined) query.limit(limit);
  return query;
}

export async function listTripRows(
  requisitionIds: readonly string[],
  executor: DbExecutor = db,
): Promise<TripRow[]> {
  if (requisitionIds.length === 0) return [];
  return executor("trips")
    .select<TripRow[]>("*")
    .whereIn("requisition_id", requisitionIds)
    .orderBy("requisition_id")
    .orderBy("position");
}

export async function listAllocationRows(
  requisitionIds: readonly string[],
  executor: DbExecutor = db,
): Promise<AllocationRow[]> {
  if (requisitionIds.length === 0) return [];
  return executor("allocations as a")
    .join("vehicles as v", "v.id", "a.vehicle_id")
    .leftJoin("drivers as d", "d.id", "a.driver_id")
    .select<AllocationRow[]>([
      "a.id",
      "a.trip_id",
      "a.requisition_id",
      "a.vehicle_id",
      "v.registration_number",
      "v.category as vehicle_category",
      "a.driver_id",
      "d.name as driver_name",
      "d.phone as driver_phone",
    ])
    .whereIn("a.requisition_id", requisitionIds);
}

export async function listMileageRows(
  requisitionIds: readonly string[],
  executor: DbExecutor = db,
): Promise<MileageRow[]> {
  if (requisitionIds.length === 0) return [];
  return executor("mileage_entries")
    .select<MileageRow[]>(["requisition_id", "trip_id", "distance_km"])
    .whereIn("requisition_id", requisitionIds);
}

/** The snapshot a submission writes (a draft has none). */
type SubmissionSnapshotColumns = Pick<
  RequisitionRow,
  "routing_unit_id" | "requester_email" | "requester_designation" | "requester_signature_file_id"
>;

export type NewRequisition = Omit<
  RequisitionRow,
  | keyof SubmissionSnapshotColumns
  | "recommender_email"
  | "recommender_department"
  | "recommender_designation"
  | "recommender_signature_file_id"
  | "recommender_authority_id"
  | "created_at"
  | "updated_at"
  | "document_name"
  | "schedule_type"
  | "recommender_id"
  | "recommender_name"
  | "recommender_message"
  | "recommended_at"
  | "transport_office_remarks"
  | "send_back_note"
  | "sent_back_by"
  | "sent_back_at"
  | "resubmitted_at"
  | "supporting_document_file_id"
> &
  Partial<SubmissionSnapshotColumns>;

export async function insertRequisition(executor: DbExecutor, row: NewRequisition): Promise<void> {
  await executor("requisitions").insert(row);
}

/** Columns the applicant-side use cases change (status, snapshot, dates, document, send-back). */
export type RequisitionChanges = Partial<
  Pick<
    RequisitionRow,
    | "requester_name"
    | "applicant_profile"
    | "department"
    | "contact_number"
    | "requisition_type"
    | "purpose"
    | "start_date"
    | "end_date"
    | "status"
    | keyof SubmissionSnapshotColumns
    | "supporting_document_file_id"
    | "transport_office_remarks"
    | "send_back_note"
    | "sent_back_by"
    | "sent_back_at"
  >
>;

export async function updateRequisitionRow(
  executor: DbExecutor,
  id: string,
  changes: RequisitionChanges,
): Promise<void> {
  await executor("requisitions").where({ id }).update(changes);
}

/** Same as `updateRequisitionRow`, and stamps `resubmitted_at` with the database clock (UTC). */
export async function updateAndStampResubmitted(
  executor: DbExecutor,
  id: string,
  changes: RequisitionChanges,
): Promise<void> {
  await executor("requisitions")
    .where({ id })
    .update({ ...changes, resubmitted_at: executor.raw("CURRENT_TIMESTAMP(3)") });
}

export async function deleteRequisitionRow(executor: DbExecutor, id: string): Promise<void> {
  await executor("requisitions").where({ id }).delete(); // trips go with it (ON DELETE CASCADE)
}

const tripColumns = (requisitionId: string, trip: PreparedTrip, position: number, id: string) => ({
  id,
  requisition_id: requisitionId,
  position,
  trip_date: trip.date,
  start_time: trip.startTime,
  end_time: trip.endTime,
  vehicle_category: trip.vehicleCategory,
  route: trip.route,
  stoppage_sequence: JSON.stringify(trip.stoppageSequence),
  passenger_groups: "[]", // legacy field, always empty for new data (Part 1 §11.10)
  status: "Pending" as const,
});

/** Adds the trips of a new requisition with fresh ids. */
export async function insertTrips(
  executor: DbExecutor,
  requisitionId: string,
  trips: PreparedTrip[],
): Promise<void> {
  if (trips.length === 0) return;
  await executor("trips").insert(
    trips.map((trip, i) => tripColumns(requisitionId, trip, i, uuid())),
  );
}

/**
 * Replaces all trips of a requisition. A trip keeps its id when the client sent the id of one of
 * the stored trips (so references to it survive an edit); every other trip gets a new id.
 */
export async function replaceTrips(
  executor: DbExecutor,
  requisitionId: string,
  trips: PreparedTrip[],
): Promise<void> {
  const stored = await executor("trips")
    .select<{ id: string }[]>("id")
    .where({ requisition_id: requisitionId });
  const storedIds = new Set(stored.map((row) => row.id));
  await executor("trips").where({ requisition_id: requisitionId }).delete();

  const used = new Set<string>();
  const rows = trips.map((trip, i) => {
    const reuse = trip.id && storedIds.has(trip.id) && !used.has(trip.id) ? trip.id : uuid();
    used.add(reuse);
    return tripColumns(requisitionId, trip, i, reuse);
  });
  if (rows.length > 0) await executor("trips").insert(rows);
}
