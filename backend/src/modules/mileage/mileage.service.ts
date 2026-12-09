import { v4 as uuid } from "uuid";
import { APP_TIME_ZONE, type ApplicationStatus } from "../../config/constants.js";
import { db } from "../../db/knex.js";
import { toHourMinute, toIso } from "../../db/time.js";
import { withTransaction } from "../../db/transaction.js";
import { isMileageEligibleRequisition } from "../../domain/mileage.js";
import { hasTripEnded, todayString } from "../../domain/schedule.js";
import { assertTransition } from "../../domain/requisitionStatus.js";
import { conflict, invalidState, notFound } from "../../errors/AppError.js";
import { offsetFor, toPage, type Page } from "../../http/pagination.js";
import type { AuthUser } from "../../middleware/auth.js";
import { audit } from "../../services/audit.js";
import { notifyUser } from "../../services/notify.js";
import { findAllocationForTrip, findTrip } from "../allocations/allocation.repository.js";
import { completeApprovedTrip } from "../requisitions/completion.service.js";
import type { RequisitionDto } from "../requisitions/requisition.mapper.js";
import { toRequisitionDto } from "../requisitions/requisition.mapper.js";
import {
  findRequisitionRow,
  listRequisitionRowsByRequester,
  listTripRows,
} from "../requisitions/requisition.repository.js";
import {
  loadDto,
  loadParts,
  requisitionNotFound,
  viewerOf,
  type RequestContext,
} from "../requisitions/requisition.service.js";
import type { MileageListQuery, RecordMileageBody } from "./mileage.schemas.js";

// Mileage (Part 1 §11.8, §12.14). Only Personal requisitions of a Teacher or Officer are eligible
// (a snapshot on the requisition). One entry per completed trip.

export const ELIGIBLE_PROFILES = ["Teacher", "Officer"];

/** `POST /trips/:tripId/mileage`. Becomes `Ready for Accounts` when every Completed trip has one. */
export async function recordMileage(
  ctx: RequestContext,
  user: AuthUser,
  tripId: string,
  body: RecordMileageBody,
): Promise<RequisitionDto> {
  const known = await findTrip(tripId);
  if (!known) throw notFound("Trip not found.");

  return withTransaction(async (trx) => {
    const row = await findRequisitionRow(known.requisition_id, trx, { forUpdate: true });
    if (!row || row.status === "Draft") throw requisitionNotFound();
    // Checked before the status rule: the last entry moves the requisition to `Ready for Accounts`,
    // and a repeat after that must still answer "already recorded", not a generic wrong-status error.
    if (await trx("mileage_entries").where({ trip_id: tripId }).first()) {
      throw conflict("MILEAGE_ALREADY_RECORDED", "Mileage was already recorded for this trip.");
    }
    assertTransition("record_mileage", row.status);
    if (
      !isMileageEligibleRequisition({
        requisitionType: row.requisition_type,
        applicantProfile: row.applicant_profile,
      })
    ) {
      throw invalidState(
        "Mileage is recorded only for personal requisitions of teachers and staff/officers.",
      );
    }

    const trip = await findTrip(tripId, trx, { forUpdate: true });
    if (!trip) throw notFound("Trip not found.");
    if (!(await findAllocationForTrip(tripId, trx))) {
      throw invalidState("This trip has no vehicle assigned.");
    }

    // A trip whose scheduled end has passed needs no separate "mark completed": saving its mileage
    // completes it in this same transaction, so nothing is left half done.
    let currentStatus: ApplicationStatus = row.status;
    if (trip.status === "Approved" && hasTripEnded(trip.trip_date, trip.end_time, new Date())) {
      assertTransition("complete_trip", row.status);
      currentStatus = await completeApprovedTrip(ctx, trx, row, tripId);
    } else if (trip.status !== "Completed") {
      throw invalidState(
        "Mileage can be recorded only after the trip is completed or its scheduled time has ended.",
      );
    }

    await trx("mileage_entries").insert({
      id: uuid(),
      requisition_id: row.id,
      trip_id: tripId,
      distance_km: body.distanceKm,
      recorded_by: user.id,
      recorded_at: trx.raw("CURRENT_TIMESTAMP(3)"),
    });

    const trips = await listTripRows([row.id], trx);
    const recorded = new Set(
      (
        await trx("mileage_entries")
          .select<{ trip_id: string }[]>("trip_id")
          .where({ requisition_id: row.id })
      ).map((entry) => entry.trip_id),
    );
    const allRecorded = trips
      .filter((item) => item.status === "Completed")
      .every((item) => recorded.has(item.id));
    const status = allRecorded ? "Ready for Accounts" : currentStatus;
    if (status !== currentStatus)
      await trx("requisitions").where({ id: row.id }).update({ status });

    await notifyUser(trx, {
      recipientUserId: row.requester_id,
      type: "Mileage Recorded",
      message: "Mileage was recorded for your trip(s).",
      linkType: "requisition",
      linkId: row.id,
    });
    await audit.log(trx, {
      ...ctx,
      action: "mileage.recorded",
      entityType: "requisition",
      entityId: row.id,
      before: { status: row.status },
      after: { tripId, distanceKm: body.distanceKm, status },
    });
    return loadDto(row.id, viewerOf(user), trx);
  });
}

// --- lists -----------------------------------------------------------------------------------------

interface TripRowView {
  trip_id: string;
  requisition_id: string;
  requester_name: string;
  department: string | null;
  trip_date: string;
  start_time: string;
  end_time: string;
  trip_status: "Approved" | "Completed";
  route: string;
  registration_number: string;
  vehicle_category: string;
  driver_name: string | null;
}

interface EntryRowView extends TripRowView {
  id: string;
  distance_km: string;
  recorded_at: string;
  by: string;
}

const tripView = (row: TripRowView) => ({
  tripId: row.trip_id,
  requisitionId: row.requisition_id,
  requesterName: row.requester_name,
  ...(row.department ? { department: row.department } : {}),
  date: row.trip_date,
  startTime: toHourMinute(row.start_time),
  endTime: toHourMinute(row.end_time),
  tripStatus: row.trip_status,
  route: row.route,
  vehicle: { registrationNumber: row.registration_number, category: row.vehicle_category },
  ...(row.driver_name ? { driverName: row.driver_name } : {}),
});

const TRIP_COLUMNS = [
  "t.id as trip_id",
  "r.id as requisition_id",
  "r.requester_name",
  "r.department",
  "t.trip_date",
  "t.start_time",
  "t.end_time",
  "t.status as trip_status",
  "t.route",
  "v.registration_number",
  "v.category as vehicle_category",
  "d.name as driver_name",
];

/**
 * `GET /mileage/awaiting`: eligible, allocated trips without an entry that are Completed, or still
 * Approved but past their scheduled end (Dhaka time); oldest first. Saving mileage for the second
 * kind completes the trip.
 */
export async function awaiting(query: MileageListQuery, now: Date = new Date()) {
  const today = todayString(now);
  const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone: APP_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);
  const base = () =>
    db("trips as t")
      .join("requisitions as r", "r.id", "t.requisition_id")
      .join("allocations as a", "a.trip_id", "t.id")
      .join("vehicles as v", "v.id", "a.vehicle_id")
      .leftJoin("drivers as d", "d.id", "a.driver_id")
      .leftJoin("mileage_entries as m", "m.trip_id", "t.id")
      .where((q) =>
        q.where("t.status", "Completed").orWhere((ended) =>
          ended
            .where("t.status", "Approved")
            .whereIn("r.status", ["Approved", "Partially Approved"])
            .andWhere((past) =>
              past
                .where("t.trip_date", "<", today)
                .orWhere((same) =>
                  same
                    .where("t.trip_date", today)
                    .andWhereRaw("TIME_FORMAT(t.end_time, '%H:%i') <= ?", [clock]),
                ),
            ),
        ),
      )
      .whereNull("m.id")
      .where("r.requisition_type", "Personal")
      .whereIn("r.applicant_profile", ELIGIBLE_PROFILES);

  const totalRow = await base().count<{ total: number | string }[]>({ total: "*" }).first();
  const rows = await base()
    .select<TripRowView[]>(TRIP_COLUMNS)
    .orderBy("t.trip_date")
    .orderBy("t.start_time")
    .orderBy("t.id")
    .limit(query.pageSize)
    .offset(offsetFor(query.page, query.pageSize));
  return toPage(rows.map(tripView), query.page, query.pageSize, Number(totalRow?.total ?? 0));
}

/** `GET /mileage`: the recorded entries, newest first. */
export async function listEntries(query: MileageListQuery) {
  const base = () =>
    db("mileage_entries as m")
      .join("trips as t", "t.id", "m.trip_id")
      .join("requisitions as r", "r.id", "m.requisition_id")
      .join("users as u", "u.id", "m.recorded_by")
      .leftJoin("allocations as a", "a.trip_id", "t.id")
      .leftJoin("vehicles as v", "v.id", "a.vehicle_id")
      .leftJoin("drivers as d", "d.id", "a.driver_id");

  const totalRow = await base().count<{ total: number | string }[]>({ total: "*" }).first();
  const rows = await base()
    .select<EntryRowView[]>([
      ...TRIP_COLUMNS,
      "m.id",
      "m.distance_km",
      "m.recorded_at",
      "u.full_name as by",
    ])
    .orderBy("m.recorded_at", "desc")
    .orderBy("m.id", "desc")
    .limit(query.pageSize)
    .offset(offsetFor(query.page, query.pageSize));
  const data = rows.map((row) => ({
    id: row.id,
    ...tripView(row),
    distanceKm: Number(row.distance_km),
    recordedAt: toIso(row.recorded_at) ?? "",
    ...(row.by ? { recordedByName: row.by } : {}),
  }));
  return toPage(data, query.page, query.pageSize, Number(totalRow?.total ?? 0));
}

/** `GET /mileage/mine`: my mileage-eligible requisitions with their status and recorded entries. */
export async function mine(user: AuthUser): Promise<{
  data: {
    requisitionId: string;
    purpose: string;
    status: string;
    mileageStatus: RequisitionDto["mileageStatus"];
    entries: { tripId: string; date: string; distanceKm: number }[];
  }[];
}> {
  const rows = (await listRequisitionRowsByRequester(user.id)).filter(
    (row) =>
      row.status !== "Draft" &&
      isMileageEligibleRequisition({
        requisitionType: row.requisition_type,
        applicantProfile: row.applicant_profile,
      }),
  );
  const parts = await loadParts(rows, db);
  return {
    data: parts.map((part) => ({
      requisitionId: part.row.id,
      purpose: part.row.purpose,
      status: part.row.status,
      mileageStatus: toRequisitionDto(part, viewerOf(user)).mileageStatus,
      entries: part.mileage.map((entry) => ({
        tripId: entry.trip_id,
        date: part.trips.find((trip) => trip.id === entry.trip_id)?.trip_date ?? "",
        distanceKm: Number(entry.distance_km),
      })),
    })),
  };
}

export type { Page };
