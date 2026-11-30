import type {
  RequestedVehicleCategory,
  TripStatus,
  VehicleCategory,
  VehicleOperationalStatus,
} from "../../config/constants.js";
import { db } from "../../db/knex.js";
import type { DbExecutor, Trx } from "../../db/transaction.js";
import type { AllocationLike } from "../../types/index.js";

export interface TripRecord {
  id: string;
  requisition_id: string;
  trip_date: string;
  start_time: string;
  end_time: string;
  vehicle_category: RequestedVehicleCategory;
  status: TripStatus;
}

/** A trip. With `forUpdate` this is a locking read (it does not start the transaction's snapshot). */
export async function findTrip(
  tripId: string,
  executor: DbExecutor = db,
  options: { forUpdate?: boolean } = {},
): Promise<TripRecord | null> {
  const query = executor("trips")
    .select<TripRecord[]>([
      "id",
      "requisition_id",
      "trip_date",
      "start_time",
      "end_time",
      "vehicle_category",
      "status",
    ])
    .where({ id: tripId });
  if (options.forUpdate) query.forUpdate();
  return (await query.first()) ?? null;
}

export interface VehicleRecord {
  id: string;
  registration_number: string;
  category: VehicleCategory;
  operational_status: VehicleOperationalStatus;
  available_for_requisition: number | boolean;
  permanent_driver_id: string | null;
}

/** The vehicle row, locked. A locking read, so it sees the latest committed data. */
export async function lockVehicle(trx: Trx, vehicleId: string): Promise<VehicleRecord | null> {
  const row = await trx("vehicles").where({ id: vehicleId }).forUpdate().first();
  return (row as VehicleRecord | undefined) ?? null;
}

/** The vehicle row, not locked. */
export async function findVehicle(
  executor: DbExecutor,
  vehicleId: string,
): Promise<VehicleRecord | null> {
  const row = await executor("vehicles").where({ id: vehicleId }).first();
  return (row as VehicleRecord | undefined) ?? null;
}

export interface DriverRecord {
  id: string;
  name: string;
  status: "Active" | "Inactive";
}

export async function lockDriver(trx: Trx, driverId: string): Promise<DriverRecord | null> {
  const row = await trx("drivers").where({ id: driverId }).forUpdate().first();
  return (row as DriverRecord | undefined) ?? null;
}

export async function findDriverStatus(
  driverId: string,
  executor: DbExecutor,
): Promise<DriverRecord | null> {
  const row = await executor("drivers")
    .select("id", "name", "status")
    .where({ id: driverId })
    .first();
  return (row as DriverRecord | undefined) ?? null;
}

export interface AllocationRecord {
  id: string;
  requisition_id: string;
  trip_id: string;
  vehicle_id: string;
  driver_id: string | null;
  alloc_date: string;
  start_time: string;
  end_time: string;
}

export async function findAllocationForTrip(
  tripId: string,
  executor: DbExecutor,
  options: { forUpdate?: boolean } = {},
): Promise<AllocationRecord | null> {
  const query = executor("allocations").where({ trip_id: tripId });
  if (options.forUpdate) query.forUpdate();
  return ((await query.first()) as AllocationRecord | undefined) ?? null;
}

/** Every vehicle's allocations on one date, as the eligibility rules expect them. */
export async function listAllocationLikesOnDate(
  date: string,
  executor: DbExecutor = db,
): Promise<AllocationLike[]> {
  const rows = await executor("allocations")
    .select<AllocationRecord[]>("*")
    .where({ alloc_date: date });
  return rows.map((row) => ({
    id: row.id,
    requisitionId: row.requisition_id,
    tripId: row.trip_id,
    vehicleId: row.vehicle_id,
    driverId: row.driver_id,
    date: row.alloc_date,
    startTime: row.start_time,
    endTime: row.end_time,
  }));
}

export interface NewAllocation {
  id: string;
  requisition_id: string;
  trip_id: string;
  vehicle_id: string;
  driver_id: string | null;
  alloc_date: string;
  start_time: string;
  end_time: string;
  allocated_by: string;
}

export async function insertAllocation(trx: Trx, row: NewAllocation): Promise<void> {
  await trx("allocations").insert({ ...row, allocated_at: trx.raw("CURRENT_TIMESTAMP(3)") });
}

export async function updateAllocation(
  trx: Trx,
  id: string,
  changes: Omit<NewAllocation, "id" | "requisition_id" | "trip_id">,
): Promise<void> {
  await trx("allocations")
    .where({ id })
    .update({ ...changes, allocated_at: trx.raw("CURRENT_TIMESTAMP(3)") });
}

export async function deleteAllocation(trx: Trx, id: string): Promise<void> {
  await trx("allocations").where({ id }).delete();
}

export type AllocationEvent =
  "assigned" | "reassigned" | "removed" | "released_on_reject" | "released_on_send_back";

export async function insertHistory(
  executor: DbExecutor,
  row: {
    trip_id: string;
    requisition_id: string;
    event: AllocationEvent;
    vehicle_id: string | null;
    driver_id: string | null;
    actor_user_id: string | null;
  },
): Promise<void> {
  await executor("allocation_history").insert(row);
}
