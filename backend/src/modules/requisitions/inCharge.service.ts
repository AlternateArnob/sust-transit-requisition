import { withTransaction } from "../../db/transaction.js";
import { assertTransition } from "../../domain/requisitionStatus.js";
import { getTripsMissingVehicleAssignment } from "../../domain/vehicleEligibility.js";
import { AppError } from "../../errors/AppError.js";
import type { AuthUser } from "../../middleware/auth.js";
import { audit } from "../../services/audit.js";
import { findTransportAdministrators, notifyUser, notifyUsers } from "../../services/notify.js";
import { insertHistory } from "../allocations/allocation.repository.js";
import type { RequisitionDto } from "./requisition.mapper.js";
import { findRequisitionRow, listTripRows, type RequisitionRow } from "./requisition.repository.js";
import type { SendBackBody } from "./requisition.schemas.js";
import {
  loadDto,
  requisitionNotFound,
  viewerOf,
  type RequestContext,
} from "./requisition.service.js";
import type { Trx } from "../../db/transaction.js";

// Transport In-Charge use cases (Part 1 §11.2 transitions 7 and 9, §12.8, §12.9): forward to the
// Administrator, and send back to the applicant (the note is optional here).

export const IN_CHARGE_NAME = "Transport In-Charge";

/** The requisition, locked, for the In-Charge to act on. A draft is private: 404. */
async function lockForStaff(trx: Trx, id: string): Promise<RequisitionRow> {
  const row = await findRequisitionRow(id, trx, { forUpdate: true });
  if (!row || row.status === "Draft") throw requisitionNotFound();
  return row;
}

/**
 * `POST /requisitions/:id/forward`: every non-rejected trip needs a vehicle first; the Administrator
 * is told. The Administrator's earlier remarks (from a send-back) are cleared.
 */
export async function forward(
  ctx: RequestContext,
  user: AuthUser,
  id: string,
): Promise<RequisitionDto> {
  return withTransaction(async (trx) => {
    const row = await lockForStaff(trx, id);
    assertTransition("forward", row.status);

    const trips = await listTripRows([id], trx);
    const allocations = await trx("allocations")
      .select<{ trip_id: string }[]>("trip_id")
      .where({ requisition_id: id });
    const missing = getTripsMissingVehicleAssignment(
      { id, trips: trips.map((trip) => ({ id: trip.id, status: trip.status })) },
      allocations.map((allocation) => ({ requisitionId: id, tripId: allocation.trip_id })),
    );
    if (missing.length > 0) {
      throw new AppError(
        409,
        "INVALID_STATE",
        "Assign a vehicle to every trip before forwarding to the Administrator.",
        { tripsMissingVehicle: missing.map((trip) => trip.id) },
      );
    }

    await trx("requisitions")
      .where({ id })
      .update({ status: "Pending Administrator", transport_office_remarks: null });

    // No dedupe key: a requisition the Administrator sends back can be forwarded again.
    await notifyUsers(trx, await findTransportAdministrators(trx), {
      type: "Forwarded to Administrator",
      message: `${row.requester_name}'s requisition has a vehicle assigned and is ready for your decision.`,
      linkType: "requisition",
      linkId: id,
    });
    await audit.log(trx, {
      ...ctx,
      action: "requisition.forwarded",
      entityType: "requisition",
      entityId: id,
      before: { status: row.status },
      after: { status: "Pending Administrator" },
    });
    return loadDto(id, viewerOf(user), trx);
  });
}

/**
 * `POST /requisitions/:id/send-back-to-applicant`, the Transport In-Charge variant: the note is
 * OPTIONAL (empty is stored as NULL and still succeeds). Every allocation is released and the
 * trips go back to `Pending`; the applicant is told, with or without the note.
 */
export async function sendBackByInCharge(
  ctx: RequestContext,
  user: AuthUser,
  id: string,
  body: SendBackBody,
): Promise<RequisitionDto> {
  const note = (body.note || body.remarks || "").trim() || null;
  return withTransaction(async (trx) => {
    const row = await lockForStaff(trx, id);
    assertTransition("send_back_by_in_charge", row.status);

    const allocations = await trx("allocations")
      .select<{ trip_id: string; vehicle_id: string; driver_id: string | null }[]>(
        "trip_id",
        "vehicle_id",
        "driver_id",
      )
      .where({ requisition_id: id })
      .forUpdate();
    for (const allocation of allocations) {
      await insertHistory(trx, {
        trip_id: allocation.trip_id,
        requisition_id: id,
        event: "released_on_send_back",
        vehicle_id: allocation.vehicle_id,
        driver_id: allocation.driver_id,
        actor_user_id: user.id,
      });
    }
    await trx("allocations").where({ requisition_id: id }).delete();
    await trx("trips")
      .where({ requisition_id: id })
      .update({ status: "Pending", rejection_reason: null, rejection_remarks: null });
    await trx("requisitions")
      .where({ id })
      .update({
        status: "Information Requested",
        send_back_note: note,
        sent_back_by: IN_CHARGE_NAME,
        sent_back_at: trx.raw("CURRENT_TIMESTAMP(3)"),
      });

    await notifyUser(trx, {
      recipientUserId: row.requester_id,
      type: "Sent Back to Applicant",
      message: note
        ? `Your requisition was sent back by the Transport In-Charge for correction: ${note}`
        : "Your requisition was sent back by the Transport In-Charge for correction. Please review it, edit and resubmit.",
      linkType: "requisition",
      linkId: id,
    });
    await audit.log(trx, {
      ...ctx,
      action: "requisition.sent_back",
      entityType: "requisition",
      entityId: id,
      before: { status: row.status, allocations: allocations.length },
      after: { status: "Information Requested", sentBackBy: IN_CHARGE_NAME, note },
    });
    return loadDto(id, viewerOf(user), trx);
  });
}
