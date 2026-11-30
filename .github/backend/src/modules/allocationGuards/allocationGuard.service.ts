import { APP_TIME_ZONE } from "../../config/constants.js";
import { db } from "../../db/knex.js";
import { toHourMinute } from "../../db/time.js";
import type { DbExecutor } from "../../db/transaction.js";
import {
  describeAllocations,
  getAllocationsBlockedByOffDay,
  getAllocationsBlockedByStudentTransport,
  getAllocationsBlockedByUnavailability,
  toAllocationConflictDetails,
} from "../../domain/allocationGuards.js";
import { todayString } from "../../domain/schedule.js";
import { conflict } from "../../errors/AppError.js";
import type { AllocationLike, OffDayLike, StudentTransportSchedule } from "../../types/index.js";

/** The off-day being created or changed (the vehicle is passed separately). */
export type OffDayInput = Pick<OffDayLike, "type" | "date" | "weekday">;

interface AllocationRow {
  id: string;
  requisition_id: string;
  trip_id: string;
  vehicle_id: string;
  driver_id: string | null;
  alloc_date: string;
  start_time: string;
  end_time: string;
}

/**
 * The vehicle's allocations dated today or later (Asia/Dhaka). An allocation whose trip is already
 * `Completed` is history and does not count, even when it is dated today or later.
 */
async function upcomingAllocations(
  executor: DbExecutor,
  vehicleId: string,
  now: Date,
): Promise<AllocationLike[]> {
  const rows = await executor("allocations as a")
    .join("trips as t", "t.id", "a.trip_id")
    .select<AllocationRow[]>("a.*")
    .where("a.vehicle_id", vehicleId)
    .where("a.alloc_date", ">=", todayString(now, APP_TIME_ZONE))
    .whereNot("t.status", "Completed")
    .orderBy("a.alloc_date")
    .orderBy("a.start_time")
    .orderBy("a.id");
  return rows.map((row) => ({
    id: row.id,
    requisitionId: row.requisition_id,
    tripId: row.trip_id,
    vehicleId: row.vehicle_id,
    driverId: row.driver_id,
    date: row.alloc_date,
    startTime: toHourMinute(row.start_time),
    endTime: toHourMinute(row.end_time),
  }));
}

const todayOf = (now: Date) => todayString(now, APP_TIME_ZONE);

/**
 * Stops a change to a vehicle, an off-day or the student-transport schedule from stranding trips
 * already allocated to the vehicle (Part 1 §11.9). Only today's and future allocations count.
 *
 * Callers run these inside their transaction, after locking the vehicle row `FOR UPDATE`. Assigning
 * a vehicle locks the same row, so the check and a concurrent allocation cannot both pass. Each
 * `409` carries `details.allocations` so the client can say which trips to reassign first.
 */
export const allocationGuardService = {
  /** Under Maintenance / Out-of-Service / not available for requisition. */
  async assertVehicleCanBecomeUnavailable(
    vehicleId: string,
    executor: DbExecutor = db,
    now: Date = new Date(),
  ): Promise<void> {
    const blocked = getAllocationsBlockedByUnavailability(
      vehicleId,
      await upcomingAllocations(executor, vehicleId, now),
      todayOf(now),
    );
    if (blocked.length > 0) {
      throw conflict(
        "VEHICLE_HAS_UPCOMING_ALLOCATIONS",
        `This vehicle has upcoming allocations (${describeAllocations(blocked)}). Reassign those trips first.`,
        { allocations: toAllocationConflictDetails(blocked) },
      );
    }
  },

  /** A new or changed off-day (one-time date, or recurring weekday). */
  async assertOffDayAllowed(
    vehicleId: string,
    offDay: OffDayInput,
    executor: DbExecutor = db,
    now: Date = new Date(),
  ): Promise<void> {
    const blocked = getAllocationsBlockedByOffDay(
      vehicleId,
      offDay,
      await upcomingAllocations(executor, vehicleId, now),
      todayOf(now),
    );
    if (blocked.length > 0) {
      throw conflict(
        "OFFDAY_CLASHES_WITH_ALLOCATIONS",
        `This off-day clashes with upcoming allocations (${describeAllocations(blocked)}). Reassign those trips first.`,
        { allocations: toAllocationConflictDetails(blocked) },
      );
    }
  },

  /** A new or replaced student-transport schedule ("free after" times per weekday). */
  async assertScheduleAllowed(
    vehicleId: string,
    schedule: StudentTransportSchedule,
    executor: DbExecutor = db,
    now: Date = new Date(),
  ): Promise<void> {
    const blocked = getAllocationsBlockedByStudentTransport(
      vehicleId,
      schedule,
      await upcomingAllocations(executor, vehicleId, now),
      todayOf(now),
    );
    if (blocked.length > 0) {
      throw conflict(
        "SCHEDULE_CLASHES_WITH_ALLOCATIONS",
        `This schedule clashes with upcoming allocations (${describeAllocations(blocked)}). Reassign those trips first.`,
        { allocations: toAllocationConflictDetails(blocked) },
      );
    }
  },
};
