import { withTransaction, type DbExecutor } from "../../db/transaction.js";
import type { ApplicationStatus } from "../../config/constants.js";
import {
  assertTransition,
  computeStatusAfterTripCompletion,
} from "../../domain/requisitionStatus.js";
import { invalidState, notFound } from "../../errors/AppError.js";
import type { AuthUser } from "../../middleware/auth.js";
import { audit } from "../../services/audit.js";
import { findTrip } from "../allocations/allocation.repository.js";
import type { RequisitionDto } from "./requisition.mapper.js";
import { findRequisitionRow, listTripRows } from "./requisition.repository.js";
import {
  loadDto,
  requisitionNotFound,
  viewerOf,
  type RequestContext,
} from "./requisition.service.js";

/**
 * `POST /trips/:tripId/complete` (Part 1 §11.7): an `Approved` trip becomes `Completed`. When no
 * trip of the requisition is left `Approved` or `Pending`, the requisition becomes `Completed`
 * too (never moving back from `Ready for Accounts`). Independent of mileage.
 */
export async function completeTrip(
  ctx: RequestContext,
  user: AuthUser,
  tripId: string,
): Promise<RequisitionDto> {
  const known = await findTrip(tripId);
  if (!known) throw notFound("Trip not found.");

  return withTransaction(async (trx) => {
    const row = await findRequisitionRow(known.requisition_id, trx, { forUpdate: true });
    if (!row || row.status === "Draft") throw requisitionNotFound();
    assertTransition("complete_trip", row.status);

    const trip = await findTrip(tripId, trx, { forUpdate: true });
    if (!trip) throw notFound("Trip not found.");
    if (trip.status !== "Approved") {
      throw invalidState(`Only an approved trip can be completed; this trip is "${trip.status}".`);
    }

    await completeApprovedTrip(ctx, trx, row, tripId);
    return loadDto(row.id, viewerOf(user), trx);
  });
}

/**
 * Marks one locked `Approved` trip `Completed` and moves the requisition on when no trip is left
 * open. Shared by the manual completion above and by recording mileage once a trip's scheduled
 * time has ended. Returns the requisition's new status.
 */
export async function completeApprovedTrip(
  ctx: RequestContext,
  trx: DbExecutor,
  row: { id: string; status: ApplicationStatus },
  tripId: string,
): Promise<ApplicationStatus> {
  await trx("trips").where({ id: tripId }).update({ status: "Completed" });
  const trips = await listTripRows([row.id], trx);
  const status = computeStatusAfterTripCompletion(trips, row.status);
  if (status !== row.status) await trx("requisitions").where({ id: row.id }).update({ status });

  await audit.log(trx, {
    ...ctx,
    action: "trip.completed",
    entityType: "requisition",
    entityId: row.id,
    before: { tripId, tripStatus: "Approved", status: row.status },
    after: { tripId, tripStatus: "Completed", status },
  });
  return status;
}
