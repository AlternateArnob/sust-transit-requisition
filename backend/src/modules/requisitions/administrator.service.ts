import { withTransaction, type Trx } from "../../db/transaction.js";
import { computeApplicationStatus, assertTransition } from "../../domain/requisitionStatus.js";
import { getVehicleEligibility } from "../../domain/vehicleEligibility.js";
import { conflict, invalidState, notFound } from "../../errors/AppError.js";
import type { AuthUser } from "../../middleware/auth.js";
import { audit } from "../../services/audit.js";
import { findTransportInCharge, notifyUser, notifyUsers } from "../../services/notify.js";
import {
  deleteAllocation,
  findAllocationForTrip,
  findTrip,
  findVehicle,
  insertHistory,
  type AllocationRecord,
  type TripRecord,
} from "../allocations/allocation.repository.js";
import { loadContext, toVehicleLike, tripLike } from "../allocations/allocation.service.js";
import type { RequisitionDto } from "./requisition.mapper.js";
import { findRequisitionRow, listTripRows, type RequisitionRow } from "./requisition.repository.js";
import type { RejectBody, SendBackToInChargeBody } from "./requisition.schemas.js";
import {
  loadDto,
  requisitionNotFound,
  viewerOf,
  type RequestContext,
} from "./requisition.service.js";

// Transport Administrator use cases (Part 1 §11.5, §12.9): decide each trip, and send the whole
// requisition back to the In-Charge. Every action locks the requisition, then changes the trips,
// the allocations, the derived status, the notifications and the audit row in one transaction.

const tripNotFound = () => notFound("Trip not found.");

/** The trip's requisition, locked, plus the trip itself, locked. A draft is a 404. */
async function lockTripAndRequisition(
  trx: Trx,
  tripId: string,
  requisitionId: string,
): Promise<{ row: RequisitionRow; trip: TripRecord }> {
  const row = await findRequisitionRow(requisitionId, trx, { forUpdate: true });
  if (!row || row.status === "Draft") throw requisitionNotFound();
  const trip = await findTrip(tripId, trx, { forUpdate: true });
  if (!trip) throw tripNotFound();
  return { row, trip };
}

/** Recomputes the requisition status from its trips (§11.5) and stores it when it changed. */
async function recomputeStatus(trx: Trx, row: RequisitionRow): Promise<string> {
  const trips = await listTripRows([row.id], trx);
  const status = computeApplicationStatus(trips, row.status);
  if (status !== row.status) await trx("requisitions").where({ id: row.id }).update({ status });
  return status;
}

const undecided = (trip: TripRecord) => {
  if (trip.status !== "Pending") {
    throw invalidState(`Only a pending trip can be decided; this trip is "${trip.status}".`);
  }
};

async function releaseAllocation(
  trx: Trx,
  allocation: AllocationRecord,
  event: "released_on_reject" | "released_on_send_back",
  userId: string,
): Promise<void> {
  await insertHistory(trx, {
    trip_id: allocation.trip_id,
    requisition_id: allocation.requisition_id,
    event,
    vehicle_id: allocation.vehicle_id,
    driver_id: allocation.driver_id,
    actor_user_id: userId,
  });
  await deleteAllocation(trx, allocation.id);
}

/** `POST /trips/:tripId/approve`: re-checks that the allocated vehicle is still eligible. */
export async function approveTrip(
  ctx: RequestContext,
  user: AuthUser,
  tripId: string,
): Promise<RequisitionDto> {
  const known = await findTrip(tripId);
  if (!known) throw tripNotFound();

  return withTransaction(async (trx) => {
    const { row, trip } = await lockTripAndRequisition(trx, tripId, known.requisition_id);
    assertTransition("decide_trip", row.status);
    undecided(trip);

    const allocation = await findAllocationForTrip(tripId, trx, { forUpdate: true });
    if (!allocation) {
      throw invalidState("This trip has no vehicle. Send the requisition back to the In-Charge.");
    }
    const vehicle = await findVehicle(trx, allocation.vehicle_id);
    const context = await loadContext(trip.trip_date, trx);
    const eligibility = vehicle
      ? getVehicleEligibility(toVehicleLike(vehicle), tripLike(trip), {
          ...context,
          excludeAllocationId: allocation.id,
        })
      : { eligible: false, blockers: ["The vehicle no longer exists"], warnings: [] };
    if (!eligibility.eligible) {
      throw conflict("VEHICLE_NOT_ELIGIBLE", "The assigned vehicle can no longer take this trip.", {
        blockers: eligibility.blockers,
        warnings: eligibility.warnings,
      });
    }

    await trx("trips")
      .where({ id: tripId })
      .update({ status: "Approved", rejection_reason: null, rejection_remarks: null });
    const status = await recomputeStatus(trx, row);

    await notifyUser(trx, {
      recipientUserId: row.requester_id,
      type: "Trip Approved",
      message: "One of your trips was approved.",
      linkType: "requisition",
      linkId: row.id,
    });
    await audit.log(trx, {
      ...ctx,
      action: "trip.approved",
      entityType: "requisition",
      entityId: row.id,
      before: { tripId, tripStatus: trip.status, status: row.status },
      after: { tripId, tripStatus: "Approved", status },
    });
    return loadDto(row.id, viewerOf(user), trx);
  });
}

/** `POST /trips/:tripId/reject`: the trip's allocation is released. */
export async function rejectTrip(
  ctx: RequestContext,
  user: AuthUser,
  tripId: string,
  body: RejectBody,
): Promise<RequisitionDto> {
  const known = await findTrip(tripId);
  if (!known) throw tripNotFound();

  return withTransaction(async (trx) => {
    const { row, trip } = await lockTripAndRequisition(trx, tripId, known.requisition_id);
    assertTransition("decide_trip", row.status);
    undecided(trip);

    const remarks = body.remarks || null;
    await trx("trips")
      .where({ id: tripId })
      .update({ status: "Rejected", rejection_reason: body.reason, rejection_remarks: remarks });
    const allocation = await findAllocationForTrip(tripId, trx, { forUpdate: true });
    if (allocation) await releaseAllocation(trx, allocation, "released_on_reject", user.id);
    const status = await recomputeStatus(trx, row);

    await notifyUser(trx, {
      recipientUserId: row.requester_id,
      type: "Trip Rejected",
      message: `One of your trips was rejected — ${body.reason}${remarks ? `: ${remarks}` : ""}.`,
      linkType: "requisition",
      linkId: row.id,
    });
    await audit.log(trx, {
      ...ctx,
      action: "trip.rejected",
      entityType: "requisition",
      entityId: row.id,
      before: { tripId, tripStatus: trip.status, status: row.status },
      after: { tripId, tripStatus: "Rejected", reason: body.reason, remarks, status },
    });
    return loadDto(row.id, viewerOf(user), trx);
  });
}

/** `POST /trips/:tripId/reset-decision`: back to Pending; the allocation is kept; nobody is told. */
export async function resetDecision(
  ctx: RequestContext,
  user: AuthUser,
  tripId: string,
): Promise<RequisitionDto> {
  const known = await findTrip(tripId);
  if (!known) throw tripNotFound();

  return withTransaction(async (trx) => {
    const { row, trip } = await lockTripAndRequisition(trx, tripId, known.requisition_id);
    assertTransition("decide_trip", row.status);
    if (trip.status !== "Approved" && trip.status !== "Rejected") {
      throw invalidState(
        `Only an approved or rejected trip can be reset; this trip is "${trip.status}".`,
      );
    }

    await trx("trips")
      .where({ id: tripId })
      .update({ status: "Pending", rejection_reason: null, rejection_remarks: null });
    const status = await recomputeStatus(trx, row);

    await audit.log(trx, {
      ...ctx,
      action: "trip.decision_reset",
      entityType: "requisition",
      entityId: row.id,
      before: { tripId, tripStatus: trip.status, status: row.status },
      after: { tripId, tripStatus: "Pending", status },
    });
    return loadDto(row.id, viewerOf(user), trx);
  });
}

/**
 * `POST /requisitions/:id/send-back-to-in-charge`: remarks required. Allowed while the requisition
 * is in the Administrator's queue (§11.5). All trips go back to Pending and every allocation is
 * released, so the In-Charge starts the assignment again.
 */
export async function sendBackToInCharge(
  ctx: RequestContext,
  user: AuthUser,
  id: string,
  body: SendBackToInChargeBody,
): Promise<RequisitionDto> {
  return withTransaction(async (trx) => {
    const row = await findRequisitionRow(id, trx, { forUpdate: true });
    if (!row || row.status === "Draft") throw requisitionNotFound();
    assertTransition("send_back_to_in_charge", row.status);

    const trips = await listTripRows([id], trx);
    if (row.status === "Partially Approved" && !trips.some((trip) => trip.status === "Pending")) {
      throw invalidState("Every trip is decided; this requisition is no longer in your queue.");
    }
    if (trips.some((trip) => trip.status === "Completed")) {
      throw invalidState("A requisition with a completed trip cannot be sent back.");
    }

    const allocations = await trx("allocations")
      .select<AllocationRecord[]>("*")
      .where({ requisition_id: id })
      .forUpdate();
    for (const allocation of allocations) {
      await releaseAllocation(trx, allocation, "released_on_send_back", user.id);
    }
    await trx("trips")
      .where({ requisition_id: id })
      .update({ status: "Pending", rejection_reason: null, rejection_remarks: null });
    await trx("requisitions")
      .where({ id })
      .update({ status: "Pending on Transport Office", transport_office_remarks: body.remarks });

    // No dedupe key: a requisition can be sent back more than once.
    await notifyUsers(trx, await findTransportInCharge(trx), {
      type: "Sent Back to Transport In Charge",
      message: `Transport Administrator sent this requisition back: ${body.remarks}`,
      linkType: "requisition",
      linkId: id,
    });
    await audit.log(trx, {
      ...ctx,
      action: "requisition.sent_back_to_in_charge",
      entityType: "requisition",
      entityId: id,
      before: { status: row.status, allocations: allocations.length },
      after: { status: "Pending on Transport Office", remarks: body.remarks },
    });
    return loadDto(id, viewerOf(user), trx);
  });
}
