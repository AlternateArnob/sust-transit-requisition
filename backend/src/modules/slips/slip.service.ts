import { v4 as uuid } from "uuid";
import { db } from "../../db/knex.js";
import { toHourMinute, toIso } from "../../db/time.js";
import { withTransaction, type DbExecutor } from "../../db/transaction.js";
import { canGenerateSlips } from "../../domain/requisitionStatus.js";
import { getEligibleDutySlipGroups, isDutySlipStale } from "../../domain/slips.js";
import { invalidState, notFound } from "../../errors/AppError.js";
import type { AuthUser } from "../../middleware/auth.js";
import { audit } from "../../services/audit.js";
import { signatureUrlFor } from "../users/user.mapper.js";
import { findUserById } from "../users/user.repository.js";
import {
  loadParts,
  requisitionNotFound,
  type RequestContext,
} from "../requisitions/requisition.service.js";
import { findRequisitionRow, type RequisitionRow } from "../requisitions/requisition.repository.js";
import type { RequisitionParts } from "../requisitions/requisition.mapper.js";

// Slips (Part 1 §12.13, §15). The PDFs are drawn by the frontend; this module authorises the call
// and returns verified JSON. A confirmation slip is built from current data and every download is
// recorded. A duty slip is built from snapshots taken when the Administrator generated it, so a
// later edit of a vehicle or driver cannot change an old slip.

const unavailable = () =>
  invalidState("Slips are available once at least one trip has been approved.");

/** Route text -> where the driver reports: the first stop (`A → B → C`), "Campus" for Personal. */
export const reportingLocationOf = (route: string): string => {
  const first = route.includes("→") ? route.split("→")[0]!.trim() : "";
  return first || "Campus";
};

// --- shared loading ------------------------------------------------------------------------------

async function loadVisible(
  id: string,
  executor: DbExecutor,
): Promise<{ row: RequisitionRow; parts: RequisitionParts }> {
  const row = await findRequisitionRow(id, executor);
  if (!row || row.status === "Draft") throw requisitionNotFound();
  const [parts] = await loadParts([row], executor);
  return { row, parts: parts! };
}

interface DriverInfo {
  id: string;
  name: string;
  designation: string;
  phone: string | null;
}

async function findDriverInfo(executor: DbExecutor, id: string): Promise<DriverInfo | null> {
  const driver = await executor("drivers")
    .select("id", "name", "designation", "phone")
    .where({ id })
    .first();
  return (driver as DriverInfo | undefined) ?? null;
}

/** The approved trips that have a driver, grouped by driver (the trips a new duty slip may list). */
function eligibleGroups(parts: RequisitionParts) {
  const trips = parts.trips.map((trip) => ({
    id: trip.id,
    date: trip.trip_date,
    startTime: toHourMinute(trip.start_time),
    endTime: toHourMinute(trip.end_time),
    status: trip.status,
    vehicleCategory: trip.vehicle_category,
    route: trip.route,
  }));
  const allocations = parts.allocations.map((allocation) => {
    const trip = trips.find((item) => item.id === allocation.trip_id)!;
    return {
      id: allocation.id,
      requisitionId: allocation.requisition_id,
      tripId: allocation.trip_id,
      vehicleId: allocation.vehicle_id,
      driverId: allocation.driver_id,
      date: trip.date,
      startTime: trip.startTime,
      endTime: trip.endTime,
      registrationNumber: allocation.registration_number,
      category: allocation.vehicle_category,
    };
  });
  return {
    allocations,
    groups: getEligibleDutySlipGroups({ id: parts.row.id, trips }, allocations),
  };
}

type Group = ReturnType<typeof eligibleGroups>["groups"][number];

const groupTrips = (group: Group) =>
  group.trips.map(({ trip, allocation }) => ({
    tripId: trip.id,
    date: trip.date,
    startTime: trip.startTime,
    endTime: trip.endTime,
    route: trip.route,
    reportingLocation: reportingLocationOf(trip.route),
    reportingTime: trip.startTime,
    vehicle: {
      id: allocation.vehicleId,
      registrationNumber: allocation.registrationNumber,
      category: allocation.category,
    },
  }));

// --- confirmation slip -----------------------------------------------------------------------------

/**
 * `GET /requisitions/:id/confirmation-slip`: the owner, or a Transport Administrator. Builds the
 * payload from the current data, stores a snapshot of it and returns it.
 */
export async function confirmationSlip(ctx: RequestContext, user: AuthUser, id: string) {
  return withTransaction(async (trx) => {
    const row = await findRequisitionRow(id, trx);
    const isOwner = row?.requester_id === user.id;
    // Anyone else (and anyone at all for a draft that is not theirs) gets a 404.
    if (!row || (!isOwner && (user.role !== "TransportAdministrator" || row.status === "Draft"))) {
      throw requisitionNotFound();
    }
    if (!canGenerateSlips(row)) throw unavailable();
    const [loaded] = await loadParts([row], trx);
    const parts = loaded!;

    const requester = row.requester_signature_file_id
      ? null
      : await findUserById(row.requester_id, trx);
    const signatureFileId = row.requester_signature_file_id ?? requester?.signatureFileId ?? null;
    const generatedAt = new Date();
    const allocationByTrip = new Map(parts.allocations.map((a) => [a.trip_id, a]));
    const payload = {
      applicationNo: row.id,
      generatedAt: generatedAt.toISOString(),
      requisition: {
        id: row.id,
        requisitionType: row.requisition_type,
        purpose: row.purpose,
        status: row.status,
        startDate: row.start_date,
        endDate: row.end_date,
      },
      requester: {
        name: row.requester_name,
        department: row.department,
        type: row.requisition_type,
        profile: row.applicant_profile,
        contact: row.contact_number,
      },
      trips: parts.trips.map((trip) => {
        const allocation = allocationByTrip.get(trip.id);
        // Like the applicant's own view: a vehicle shows only for approved or completed trips.
        const shown = allocation && (trip.status === "Approved" || trip.status === "Completed");
        return {
          tripId: trip.id,
          date: trip.trip_date,
          startTime: toHourMinute(trip.start_time),
          endTime: toHourMinute(trip.end_time),
          route: trip.route,
          stoppageSequence:
            typeof trip.stoppage_sequence === "string"
              ? (JSON.parse(trip.stoppage_sequence) as string[])
              : trip.stoppage_sequence,
          status: trip.status,
          vehicle: shown
            ? {
                registrationNumber: allocation.registration_number,
                category: allocation.vehicle_category,
              }
            : null,
          driver:
            shown && allocation.driver_id
              ? { name: allocation.driver_name, phone: allocation.driver_phone }
              : null,
          ...(trip.rejection_reason ? { rejectionReason: trip.rejection_reason } : {}),
          ...(trip.rejection_remarks ? { rejectionRemarks: trip.rejection_remarks } : {}),
        };
      }),
      // Directory D7: the signature the requester had at submit; an old requisition without a
      // snapshot falls back to the account's current one.
      ...(signatureFileId ? { signatureUrl: signatureUrlFor(signatureFileId) } : {}),
      ...(row.recommender_id
        ? {
            recommender: {
              name: row.recommender_name,
              designation: row.recommender_designation,
              department: row.recommender_department,
              ...(row.recommender_signature_file_id
                ? { signatureUrl: signatureUrlFor(row.recommender_signature_file_id) }
                : {}),
            },
          }
        : {}),
    };

    const slipId = uuid();
    await trx("confirmation_slips").insert({
      id: slipId,
      requisition_id: id,
      generated_by: user.id,
      generated_at: generatedAt,
      snapshot: JSON.stringify(payload),
    });
    await audit.log(trx, {
      ...ctx,
      action: "slip.confirmation_generated",
      entityType: "requisition",
      entityId: id,
      after: { slipId },
    });
    return { slipId, ...payload };
  });
}

// --- duty slips: listing -------------------------------------------------------------------------

interface SlipRow {
  id: string;
  requisition_id: string;
  driver_id: string | null;
  driver_name: string;
  driver_designation: string;
  generated_by: string;
  generated_at: string;
  superseded_by_id: string | null;
}

interface SlipTripRow {
  duty_slip_id: string;
  trip_id: string;
  vehicle_id: string | null;
  vehicle_registration_number: string;
  vehicle_category: string;
  trip_date: string;
  start_time: string;
  end_time: string;
  route: string;
}

async function loadSlips(executor: DbExecutor, requisitionId: string) {
  const slips = await executor("duty_slips")
    .select<SlipRow[]>("*")
    .where({ requisition_id: requisitionId })
    .orderBy("generated_at", "desc")
    .orderBy("id", "desc");
  const trips =
    slips.length === 0
      ? []
      : await executor("duty_slip_trips")
          .select<SlipTripRow[]>("*")
          .whereIn(
            "duty_slip_id",
            slips.map((slip) => slip.id),
          )
          .orderBy("trip_date")
          .orderBy("start_time");
  return { slips, trips };
}

const snapshotTrips = (trips: SlipTripRow[]) =>
  trips.map((trip) => ({
    tripId: trip.trip_id,
    date: trip.trip_date,
    startTime: toHourMinute(trip.start_time),
    endTime: toHourMinute(trip.end_time),
    route: trip.route,
    reportingLocation: reportingLocationOf(trip.route),
    reportingTime: toHourMinute(trip.start_time),
    vehicle: {
      ...(trip.vehicle_id ? { id: trip.vehicle_id } : {}),
      registrationNumber: trip.vehicle_registration_number,
      category: trip.vehicle_category,
    },
  }));

/**
 * `GET /requisitions/:id/duty-slips`: per driver, the trips a new slip could list and the slip
 * history (newest first). Older slips are `superseded`; the current one is `stale` when a trip it
 * lists now has another vehicle (or none).
 */
export async function listDutySlips(id: string) {
  const { parts } = await loadVisible(id, db);
  const { groups, allocations } = eligibleGroups(parts);
  const { slips, trips } = await loadSlips(db, id);

  const slipDriverIds = slips.flatMap((slip) => (slip.driver_id ? [slip.driver_id] : []));
  const driverIds = [...new Set([...groups.map((g) => g.driverId), ...slipDriverIds])];
  const data = [];
  for (const driverId of driverIds) {
    const group = groups.find((g) => g.driverId === driverId);
    const driverSlips = slips.filter((slip) => slip.driver_id === driverId);
    const driver = await findDriverInfo(db, driverId);
    data.push({
      driverId,
      driverName: driver?.name ?? driverSlips[0]?.driver_name ?? "",
      driverDesignation: driver?.designation ?? driverSlips[0]?.driver_designation ?? "",
      eligibleTrips: group ? groupTrips(group) : [],
      slips: driverSlips.map((slip) => {
        const own = trips.filter((trip) => trip.duty_slip_id === slip.id);
        const superseded = slip.superseded_by_id !== null;
        return {
          id: slip.id,
          generatedAt: toIso(slip.generated_at) ?? "",
          superseded,
          ...(superseded ? { supersededById: slip.superseded_by_id } : {}),
          stale:
            !superseded &&
            isDutySlipStale(
              { trips: own.map((trip) => ({ tripId: trip.trip_id, vehicleId: trip.vehicle_id })) },
              allocations,
            ),
          trips: snapshotTrips(own),
        };
      }),
    });
  }
  return { data };
}

// --- duty slips: generate (Administrator) and download data (In-Charge, Administrator) ---------------

function dutyPayload(
  row: RequisitionRow,
  driver: { name: string; designation: string; phone: string | null; id: string | null },
  trips: ReturnType<typeof snapshotTrips>,
  slip: { id: string | null; generatedAt: string; status: "Active" | "Superseded" },
) {
  return {
    slipId: slip.id,
    applicationNo: row.id,
    status: slip.status,
    generatedAt: slip.generatedAt,
    purpose: row.purpose,
    driver,
    trips,
  };
}

/**
 * `POST /requisitions/:id/duty-slips` (Administrator): snapshots the driver's approved trips as a
 * new slip and supersedes the driver's previous active slip for this requisition.
 */
export async function generateDutySlip(
  ctx: RequestContext,
  user: AuthUser,
  id: string,
  driverId: string,
) {
  return withTransaction(async (trx) => {
    const locked = await findRequisitionRow(id, trx, { forUpdate: true });
    if (!locked || locked.status === "Draft") throw requisitionNotFound();
    if (!canGenerateSlips(locked)) throw unavailable();

    const { row, parts } = await loadVisible(id, trx);
    const group = eligibleGroups(parts).groups.find((g) => g.driverId === driverId);
    if (!group) throw notFound("This driver has no approved trips on this requisition.");
    const driver = await findDriverInfo(trx, driverId);
    if (!driver) throw notFound("Driver not found.");

    const previous = await trx("duty_slips")
      .select<{ id: string }[]>("id")
      .where({ requisition_id: id, driver_id: driverId })
      .whereNull("superseded_by_id")
      .forUpdate();

    const slipId = uuid();
    const generatedAt = new Date();
    await trx("duty_slips").insert({
      id: slipId,
      requisition_id: id,
      driver_id: driverId,
      driver_name: driver.name,
      driver_designation: driver.designation,
      generated_by: user.id,
      generated_at: generatedAt,
    });
    await trx("duty_slip_trips").insert(
      group.trips.map(({ trip, allocation }) => ({
        duty_slip_id: slipId,
        trip_id: trip.id,
        vehicle_id: allocation.vehicleId,
        vehicle_registration_number: allocation.registrationNumber,
        vehicle_category: allocation.category,
        trip_date: trip.date,
        start_time: trip.startTime,
        end_time: trip.endTime,
        route: trip.route,
      })),
    );
    if (previous.length > 0) {
      await trx("duty_slips")
        .whereIn(
          "id",
          previous.map((slip) => slip.id),
        )
        .update({ superseded_by_id: slipId });
    }
    await audit.log(trx, {
      ...ctx,
      action: previous.length > 0 ? "slip.duty_regenerated" : "slip.duty_generated",
      entityType: "requisition",
      entityId: id,
      after: {
        slipId,
        driverId,
        tripCount: group.trips.length,
        supersedes: previous.map((slip) => slip.id),
      },
    });

    return dutyPayload(row, driver, groupTrips(group), {
      id: slipId,
      generatedAt: generatedAt.toISOString(),
      status: "Active",
    });
  });
}

/**
 * `GET /requisitions/:id/duty-slips/:driverId/data` (In-Charge, Administrator): the data to draw
 * the PDF from the current allocation. It creates no record and supersedes nothing.
 */
export async function dutySlipData(id: string, driverId: string) {
  const { row, parts } = await loadVisible(id, db);
  if (!canGenerateSlips(row)) throw unavailable();
  const group = eligibleGroups(parts).groups.find((g) => g.driverId === driverId);
  if (!group) throw notFound("This driver has no approved trips on this requisition.");
  const driver = await findDriverInfo(db, driverId);
  if (!driver) throw notFound("Driver not found.");
  return dutyPayload(row, driver, groupTrips(group), {
    id: null,
    generatedAt: new Date().toISOString(),
    status: "Active",
  });
}
