import { v4 as uuid } from "uuid";
import { db } from "../../db/knex.js";
import { withTransaction } from "../../db/transaction.js";
import type { DbExecutor } from "../../db/transaction.js";
import { getVehicleEligibility, type VehicleEligibility } from "../../domain/vehicleEligibility.js";
import { assertTransition } from "../../domain/requisitionStatus.js";
import { getWeekdayFromDate } from "../../domain/schedule.js";
import { AppError, conflict, notFound, validation } from "../../errors/AppError.js";
import type { AuthUser } from "../../middleware/auth.js";
import { audit } from "../../services/audit.js";
import type { StudentTransportEntryLike, VehicleLike } from "../../types/index.js";
import { toOffDayLike } from "../offDays/offDay.mapper.js";
import { listOffDayRowsApplyingOn } from "../offDays/offDay.repository.js";
import type { RequisitionDto } from "../requisitions/requisition.mapper.js";
import { findRequisitionRow } from "../requisitions/requisition.repository.js";
import {
  loadDto,
  requisitionNotFound,
  viewerOf,
  type RequestContext,
} from "../requisitions/requisition.service.js";
import { toScheduleLike } from "../transportSchedule/transportSchedule.mapper.js";
import { listAllSlots, listEntries } from "../transportSchedule/transportSchedule.repository.js";
import { toVehicleDetailDto, type VehicleDetailDto } from "../vehicles/vehicle.mapper.js";
import { listVehicles } from "../vehicles/vehicle.repository.js";
import {
  deleteAllocation,
  findAllocationForTrip,
  findDriverStatus,
  findTrip,
  insertAllocation,
  insertHistory,
  listAllocationLikesOnDate,
  lockDriver,
  lockVehicle,
  updateAllocation,
  type TripRecord,
  type VehicleRecord,
} from "./allocation.repository.js";
import type { AssignVehicleBody } from "./allocation.schemas.js";

// Vehicle allocation (Part 1 §11.6). Double-booking is prevented by locking the vehicle row and
// then checking eligibility against data read after the lock was granted.

const tripNotFound = () => notFound("Trip not found.");

export const toVehicleLike = (row: VehicleRecord): VehicleLike => ({
  id: row.id,
  category: row.category,
  operationalStatus: row.operational_status,
  availableForRequisition: Boolean(row.available_for_requisition),
  permanentDriverId: row.permanent_driver_id,
});

export const tripLike = (trip: TripRecord) => ({
  date: trip.trip_date,
  startTime: trip.start_time,
  endTime: trip.end_time,
  vehicleCategory: trip.vehicle_category,
});

/** Off-days, student-transport schedules and allocations that matter for one trip date. */
export async function loadContext(date: string, executor: DbExecutor) {
  const [offDayRows, entries, slots, allocations] = await Promise.all([
    listOffDayRowsApplyingOn(date, getWeekdayFromDate(date), executor),
    listEntries(executor),
    listAllSlots(executor),
    listAllocationLikesOnDate(date, executor),
  ]);
  const studentTransport: StudentTransportEntryLike[] = entries.map((entry) =>
    toScheduleLike(
      entry,
      slots.filter((slot) => slot.entry_id === entry.id),
    ),
  );
  return { offDays: offDayRows.map(toOffDayLike), studentTransport, allocations };
}

// --- vehicle options -----------------------------------------------------------------------------

export interface VehicleOptionDto extends VehicleEligibility {
  vehicle: VehicleDetailDto;
}

/**
 * `GET /trips/:tripId/vehicle-options`: every vehicle with its blockers and warnings for this trip,
 * eligible ones first. The trip's own allocation does not block itself.
 */
export async function vehicleOptions(tripId: string): Promise<{ data: VehicleOptionDto[] }> {
  const trip = await findTrip(tripId);
  if (!trip) throw tripNotFound();
  const requisition = await findRequisitionRow(trip.requisition_id);
  if (!requisition || requisition.status === "Draft") throw tripNotFound();

  const [context, rows, own] = await Promise.all([
    loadContext(trip.trip_date, db),
    listVehicles({}),
    findAllocationForTrip(tripId, db),
  ]);
  const options = rows.map((row) => ({
    vehicle: toVehicleDetailDto(row),
    ...getVehicleEligibility(
      {
        id: row.id,
        category: row.category,
        operationalStatus: row.operational_status,
        availableForRequisition: Boolean(row.available_for_requisition),
        permanentDriverId: row.permanent_driver_id,
      },
      tripLike(trip),
      { ...context, ...(own ? { excludeAllocationId: own.id } : {}) },
    ),
  }));
  // Eligible first; `listVehicles` already orders by registration number and the sort is stable.
  options.sort((a, b) => Number(b.eligible) - Number(a.eligible));
  return { data: options };
}

// --- assign / reassign ---------------------------------------------------------------------------

export interface AssignResult {
  requisition: RequisitionDto;
  warnings: string[];
}

/**
 * `PUT /trips/:tripId/allocation`. Lock order: driver, vehicle, requisition (the same driver-then-
 * vehicle order as the vehicle API). Every read before the vehicle lock is a locking read, so the
 * transaction's snapshot starts only after the lock is granted and the eligibility check sees every
 * allocation another request committed while this one waited.
 */
export async function assignVehicle(
  ctx: RequestContext,
  user: AuthUser,
  tripId: string,
  body: AssignVehicleBody,
): Promise<AssignResult> {
  // Outside the transaction on purpose: a plain read inside it would start the snapshot too early.
  const known = await findTrip(tripId);
  if (!known) throw tripNotFound();

  return withTransaction(async (trx) => {
    let explicitDriver: Awaited<ReturnType<typeof lockDriver>> = null;
    if (body.driverId) {
      explicitDriver = await lockDriver(trx, body.driverId);
      if (!explicitDriver) {
        throw validation([{ path: "driverId", message: "This driver does not exist." }]);
      }
    }
    const vehicle = await lockVehicle(trx, body.vehicleId);
    if (!vehicle) {
      throw validation([{ path: "vehicleId", message: "This vehicle does not exist." }]);
    }

    const requisition = await findRequisitionRow(known.requisition_id, trx, { forUpdate: true });
    if (!requisition || requisition.status === "Draft") throw requisitionNotFound();
    assertTransition("assign_vehicle", requisition.status);

    const trip = await findTrip(tripId, trx, { forUpdate: true });
    if (!trip) throw tripNotFound();
    if (trip.status === "Rejected") {
      throw new AppError(409, "INVALID_STATE", "A rejected trip does not need a vehicle.");
    }
    const current = await findAllocationForTrip(tripId, trx, { forUpdate: true });

    // From here on the plain reads start the snapshot, after the vehicle lock was granted.
    const context = await loadContext(trip.trip_date, trx);
    const eligibility = getVehicleEligibility(toVehicleLike(vehicle), tripLike(trip), {
      ...context,
      ...(current ? { excludeAllocationId: current.id } : {}),
    });
    if (!eligibility.eligible) {
      throw conflict("VEHICLE_NOT_ELIGIBLE", "This vehicle cannot be assigned to this trip.", {
        blockers: eligibility.blockers,
        warnings: eligibility.warnings,
      });
    }

    const driverId = explicitDriver?.id ?? vehicle.permanent_driver_id;
    const driver = explicitDriver ?? (driverId ? await findDriverStatus(driverId, trx) : null);
    if (driver && driver.status !== "Active") {
      throw validation([{ path: "driverId", message: "This driver is not active." }]);
    }

    const unchanged =
      current !== null && current.vehicle_id === vehicle.id && current.driver_id === driverId;
    if (!unchanged) {
      const row = {
        vehicle_id: vehicle.id,
        driver_id: driverId,
        alloc_date: trip.trip_date,
        start_time: trip.start_time,
        end_time: trip.end_time,
        allocated_by: user.id,
      };
      if (current) await updateAllocation(trx, current.id, row);
      else {
        await insertAllocation(trx, {
          id: uuid(),
          requisition_id: requisition.id,
          trip_id: trip.id,
          ...row,
        });
      }
      const event = current ? "reassigned" : "assigned";
      await insertHistory(trx, {
        trip_id: trip.id,
        requisition_id: requisition.id,
        event,
        vehicle_id: vehicle.id,
        driver_id: driverId,
        actor_user_id: user.id,
      });
      await audit.log(trx, {
        ...ctx,
        action: `allocation.${event}`,
        entityType: "requisition",
        entityId: requisition.id,
        before: current ? { vehicleId: current.vehicle_id, driverId: current.driver_id } : null,
        after: { tripId: trip.id, vehicleId: vehicle.id, driverId },
      });
    }
    return {
      requisition: await loadDto(requisition.id, viewerOf(user), trx),
      warnings: eligibility.warnings,
    };
  });
}

// --- remove --------------------------------------------------------------------------------------

/** `DELETE /trips/:tripId/allocation` (only while the requisition is in the In-Charge queue). */
export async function removeAllocation(
  ctx: RequestContext,
  user: AuthUser,
  tripId: string,
): Promise<void> {
  const known = await findTrip(tripId);
  if (!known) throw tripNotFound();

  await withTransaction(async (trx) => {
    const requisition = await findRequisitionRow(known.requisition_id, trx, { forUpdate: true });
    if (!requisition || requisition.status === "Draft") throw requisitionNotFound();
    assertTransition("assign_vehicle", requisition.status);

    const current = await findAllocationForTrip(tripId, trx, { forUpdate: true });
    if (!current) throw notFound("This trip has no vehicle assigned.");
    await deleteAllocation(trx, current.id);
    await insertHistory(trx, {
      trip_id: tripId,
      requisition_id: requisition.id,
      event: "removed",
      vehicle_id: current.vehicle_id,
      driver_id: current.driver_id,
      actor_user_id: user.id,
    });
    await audit.log(trx, {
      ...ctx,
      action: "allocation.removed",
      entityType: "requisition",
      entityId: requisition.id,
      before: { tripId, vehicleId: current.vehicle_id, driverId: current.driver_id },
    });
  });
}
